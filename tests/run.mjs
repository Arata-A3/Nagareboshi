// 星屑の観測者の自動テスト
// 使い方: node tests/run.mjs
// 小さな HTTP サーバーでゲームを配信し、ヘッドレス Chrome を DevTools プロトコルで操作して確かめる。
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { readFileSync, existsSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, extname, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const CHROME = process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json' };

// --- 配信 ---
const server = createServer((req, res) => {
  let path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (path.endsWith('/')) path += 'index.html';
  const file = join(ROOT, path);
  if (!file.startsWith(ROOT) || !existsSync(file)) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'Content-Type': TYPES[extname(file)] || 'application/octet-stream' });
  res.end(readFileSync(file));
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const BASE = `http://127.0.0.1:${server.address().port}/`;

// --- Chrome ---
const port = 9300 + Math.floor(Math.random() * 500);
const chrome = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${mkdtempSync(join(tmpdir(), 'nagare-'))}`, '--autoplay-policy=no-user-gesture-required', 'about:blank'], { stdio: 'ignore' });
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let targets = [];
for (let i = 0; i < 50 && !targets.length; i++) {
  try { targets = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).filter(t => t.type === 'page'); } catch { }
  if (!targets.length) await sleep(200);
}
const ws = new WebSocket(targets[0].webSocketDebuggerUrl);
await new Promise(r => ws.addEventListener('open', r));
let msgId = 0;
const waits = new Map();
const errors = [];
ws.addEventListener('message', (ev) => {
  const m = JSON.parse(ev.data);
  if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
  if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
});
const send = (method, params = {}) => new Promise(r => { const i = ++msgId; waits.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
await send('Page.enable');
await send('Runtime.enable');

async function evaluate(expr) {
  const r = await send('Runtime.evaluate', { expression: `(async () => { ${expr} })()`, awaitPromise: true, returnByValue: true });
  if (r.result.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description || r.result.exceptionDetails.text);
  return r.result.result.value;
}

// ページを開く。save を渡すとそのセーブ（文字列）を入れてから開く。null なら空の状態
async function open({ save = null, width = 1366, height = 768, mobile = false } = {}) {
  await send('Page.navigate', { url: 'about:blank' }); // 前のページの自動保存が書き戻さないよう、先に離れる
  await sleep(150);
  await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile });
  await send('Page.navigate', { url: BASE });
  await sleep(400);
  await evaluate(`resetting = true; localStorage.clear(); ${save !== null ? `localStorage.setItem('nagareboshi_idle_save', ${JSON.stringify(save)});` : ''}`);
  await send('Page.navigate', { url: BASE + '?t=' + Date.now() });
  await sleep(900);
}

// --- テスト ---
const tests = [];
const test = (name, fn) => tests.push({ name, fn });
const assert = (cond, msg) => { if (!cond) throw new Error(msg); };

test('起動して一覧が表示され、エラーが出ない', async () => {
  await open();
  const r = await evaluate(`return { tech: document.querySelectorAll('#tech-list .upgrade-card').length, equip: document.querySelectorAll('#equip-list .upgrade-card').length, consts: document.querySelectorAll('.constellation-card').length };`);
  assert(r.tech === 6 && r.equip === 5 && r.consts === 17, JSON.stringify(r));
});

test('版の表示・?v=・version.json がそろっている', async () => {
  await open();
  const r = await evaluate(`
    const v = await (await fetch('version.json')).json();
    const html = await (await fetch('index.html')).text();
    const qs = [...html.matchAll(/\\?v=([0-9.]+)/g)].map(m => m[1]);
    return { app: APP_VERSION, json: v.version, top: v.history[0].version, btn: document.getElementById('version-btn').textContent, qs };`);
  assert(r.app === r.json && r.app === r.top, JSON.stringify(r));
  assert(r.btn === 'v' + r.app, JSON.stringify(r));
  assert(r.qs.length >= 2 && r.qs.every(q => q === r.app), JSON.stringify(r));
});

test('画面の文字とコードに絵文字がない', async () => {
  await open();
  const found = await evaluate(`
    const texts = [document.body.innerText, ...await Promise.all(['app.js', 'index.html', 'version.json'].map(async f => (await fetch(f)).text()))];
    return [...new Set(texts.join('').match(/\\p{Extended_Pictographic}/gu) || [])];`);
  assert(found.length === 0, '絵文字: ' + found.join(' '));
});

test('流れ星の動きが画面のリフレッシュレートに左右されない', async () => {
  await open();
  const r = await evaluate(`
    function run(fps) {
      const s = new ShootingStar();
      s.x = 100; s.y = 100; s.vx = 3; s.vy = 1;
      const dt = 1000 / fps;
      for (let i = 0; i < fps; i++) { gameClock += dt; s.update(dt / FRAME_MS); }
      return { x: s.x, tail: Math.hypot(s.tail[s.tail.length - 1].x - s.tail[0].x, s.tail[s.tail.length - 1].y - s.tail[0].y) };
    }
    return { a: run(60), b: run(144) };`);
  assert(Math.abs(r.a.x - r.b.x) < 1, JSON.stringify(r));
  assert(Math.abs(r.a.tail - r.b.tail) < 8, JSON.stringify(r));
});

test('長く止まっていたフレームの分は星屑が入らない', async () => {
  await open();
  const r = await evaluate(`
    state.equip.orbit = 100; state.stardust = 0;
    lastTime = 0; gameLoop(1000); gameLoop(61000);
    const afterGap = state.stardust;
    gameLoop(61100);
    return { afterGap, afterStep: state.stardust };`);
  assert(r.afterGap === 0, JSON.stringify(r));
  assert(r.afterStep > 0, JSON.stringify(r));
});

test('壊れたセーブでも起動し、壊れたデータを退避する', async () => {
  await open({ save: '{broken' });
  const r = await evaluate(`return { stardust: state.stardust, backup: localStorage.getItem('nagareboshi_idle_save_corrupted'), cards: document.querySelectorAll('.upgrade-card').length };`);
  assert(r.stardust === 0 && r.backup === '{broken' && r.cards > 0, JSON.stringify(r));
});

test('古いセーブ（累計破片なし・NaN 混じり）を読める', async () => {
  await open({ save: JSON.stringify({ stardust: 500, totalStardust: 'abc', shards: 3, tech: { net: 2 }, constellations: { cygnus: true } }) });
  const r = await evaluate(`return { s: state.stardust, t: state.totalStardust, e: state.totalShardsEarned, net: state.tech.net, lens: state.tech.lens, v: state.saveVersion };`);
  assert(r.s === 500 && r.t === 0 && r.e === 8 && r.net === 2 && r.lens === 0 && r.v === SAVE_VERSION_EXPECTED, JSON.stringify(r));
});

test('タップ（pointerdown）で流れ星を捕まえられる', async () => {
  await open();
  const r = await evaluate(`
    shootingStars.length = 0;
    const s = new ShootingStar(); s.x = 300; s.y = 300; s.vx = 0; s.vy = 0; s.rarity = 'common';
    shootingStars.push(s);
    const before = state.stardust;
    document.getElementById('space-canvas').dispatchEvent(new PointerEvent('pointerdown', { pointerType: 'touch', clientX: 305, clientY: 302, bubbles: true, cancelable: true }));
    return { gained: state.stardust - before, dead: s.dead };`);
  assert(r.gained > 0 && r.dead, JSON.stringify(r));
});

test('パネルの上のタップでは流れ星を捕まえない', async () => {
  await open();
  const r = await evaluate(`
    shootingStars.length = 0;
    const panel = document.getElementById('control-panel').getBoundingClientRect();
    const s = new ShootingStar(); s.x = panel.left + 40; s.y = panel.top + 40; s.vx = 0; s.vy = 0;
    shootingStars.push(s);
    document.querySelector('.panel-tabs').dispatchEvent(new PointerEvent('pointerdown', { pointerType: 'mouse', button: 0, clientX: s.x, clientY: s.y, bubbles: true }));
    return s.dead;`);
  assert(r === false, 'パネル越しに捕まえてしまった');
});

test('データ初期化で自分のキーだけ消え、書き戻されない', async () => {
  await open({ save: JSON.stringify({ stardust: 999 }) });
  await evaluate(`localStorage.setItem('other_game', 'keep'); document.getElementById('reset-game-btn').click(); await new Promise(r => setTimeout(r, 50)); document.getElementById('confirm-ok').click();`);
  await sleep(1200);
  const r = await evaluate(`return { s: state.stardust, other: localStorage.getItem('other_game') };`);
  assert(r.s === 0 && r.other === 'keep', JSON.stringify(r));
});

test('流星群までの残り時間と開催中の残りがリロードで保たれる', async () => {
  await open({ save: JSON.stringify({ showerCountdown: 12345, showerRemaining: 0 }) });
  const a = await evaluate(`return showerCountdown;`);
  assert(a > 11000 && a <= 12345, '残り時間 ' + a);
  await open({ save: JSON.stringify({ showerCountdown: 0, showerRemaining: 20000 }) });
  const b = await evaluate(`return { active: isMeteorShowerActive(), rem: showerRemaining, badge: document.getElementById('meteor-badge').classList.contains('show') };`);
  assert(b.active && b.rem > 18000 && b.rem <= 20000 && b.badge, JSON.stringify(b));
});

for (const [w, h] of [[390, 844], [360, 640], [667, 375]]) {
  test(`スマホ ${w}x${h}: 星座がパネルとヘッダーに隠れず、横にはみ出さない`, async () => {
    await open({ width: w, height: h, mobile: true });
    const r = await evaluate(`
      sky = { ...skyTarget };
      const panel = document.getElementById('control-panel').getBoundingClientRect();
      const header = document.querySelector('header').getBoundingClientRect();
      const pts = Object.values(CONSTELLATIONS_INFO).flatMap(c => c.stars.map(skyPoint));
      const covered = pts.filter(p => (p.x > panel.left && p.x < panel.right && p.y > panel.top && p.y < panel.bottom) || p.y < header.bottom - 4 || p.x < 0 || p.x > innerWidth);
      return { covered: covered.length, scrollW: document.documentElement.scrollWidth, w: innerWidth };`);
    assert(r.covered === 0, '隠れる星 ' + r.covered);
    assert(r.scrollW <= r.w, '横にはみ出す ' + JSON.stringify(r));
  });
}

// --- 実行 ---
const SAVE_VERSION_EXPECTED = Number((readFileSync(join(ROOT, 'app.js'), 'utf8').match(/const SAVE_VERSION = (\d+)/) || [])[1]);
let failed = 0;
for (const t of tests) {
  errors.length = 0;
  try {
    await t.fn.call(null);
    if (errors.length) throw new Error('ページのエラー: ' + errors.join(' / '));
    console.log(`ok   ${t.name}`);
  } catch (e) {
    failed++;
    console.log(`FAIL ${t.name}\n     ${e.message}`);
  }
}
console.log(failed ? `\n${failed} 件失敗 / ${tests.length} 件` : `\nすべて成功 (${tests.length} 件)`);
ws.close();
chrome.kill();
server.close();
process.exit(failed ? 1 : 0);
