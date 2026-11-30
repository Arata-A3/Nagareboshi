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
      s.x = 100; s.y = 100; s.vx = 3; s.vy = 1; s.tailLength = 15; // レア度で尾の長さが変わるので固定する
      const dt = 1000 / fps;
      for (let i = 0; i < fps; i++) { gameClock += dt; s.update(dt / FRAME_MS); }
      return { x: s.x, tail: Math.hypot(s.tail[s.tail.length - 1].x - s.tail[0].x, s.tail[s.tail.length - 1].y - s.tail[0].y) };
    }
    return { a: run(60), b: run(144) };`);
  assert(Math.abs(r.a.x - r.b.x) < 1, JSON.stringify(r));
  assert(Math.abs(r.a.tail - r.b.tail) < 8, JSON.stringify(r));
});

test('別のタブや最小化で止まっていた分は、自動収集の分だけまとめて入る', async () => {
  await open();
  const r = await evaluate(`
    state.equip.orbit = 100; state.stardust = 0;
    lastTime = 0; gameLoop(1000);
    const sps = getSPS();
    const clock0 = gameClock;
    gameLoop(61000); // 60 秒止まっていた
    return { sps, afterGap: state.stardust, clockMoved: gameClock - clock0 };`);
  // 60 秒分の自動収集だけが入り、ゲームの中の時計（流れ星など）は進まない
  assert(r.afterGap === Math.floor(r.sps * 60), JSON.stringify(r));
  assert(r.clockMoved === 0, JSON.stringify(r));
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

test('夜空を押すと、ほかの要素にさえぎられず夜空（canvas）に届く', async () => {
  for (const [w, h, mobile] of [[1366, 768, false], [390, 844, true], [667, 375, true]]) {
    await open({ width: w, height: h, mobile });
    const r = await evaluate(`
      updateSkyTarget();
      const pts = [[skyTarget.x + skyTarget.w * 0.3, skyTarget.y + skyTarget.h * 0.4], [skyTarget.x + skyTarget.w * 0.6, skyTarget.y + skyTarget.h * 0.2], [skyTarget.x + skyTarget.w * 0.5, skyTarget.y + skyTarget.h * 0.7]];
      return pts.map(([x, y]) => { const el = document.elementFromPoint(x, y); return el ? (el.id || el.className || el.tagName) : null; });`);
    assert(r.every(t => t === 'space-canvas'), `${w}x${h}: ${JSON.stringify(r)}`);
  }
});

for (const [label, dx] of [['頭', 0], ['少し後ろの尾', -70]]) {
  test(`本物のクリックで、流れ星の${label}を押すと捕まえられる`, async () => {
    await open();
    await evaluate(`
      shootingStars.length = 0;
      const s = new ShootingStar(); s.rarity = 'common'; s.x = 400; s.y = 300; s.vx = 0; s.vy = 0;
      // 右へ動いてきたことにする（100ms 前に 70px 左にいた）
      s.tail = [{ x: 330, y: 300, t: gameClock - 100 }, { x: 365, y: 300, t: gameClock - 50 }];
      s.update = () => {};
      shootingStars.push(s);
      window.__s = s; window.__before = state.stardust;`);
    for (const type of ['mousePressed', 'mouseReleased']) {
      await send('Input.dispatchMouseEvent', { type, x: 400 + dx, y: 300, button: 'left', clickCount: 1 });
    }
    const r = await evaluate(`return { dead: __s.dead, gained: state.stardust - __before };`);
    assert(r.dead && r.gained > 0, JSON.stringify(r));
  });
}

test('流れ星から離れた所を押しても捕まえない', async () => {
  await open();
  await evaluate(`
    shootingStars.length = 0;
    const s = new ShootingStar(); s.x = 400; s.y = 300; s.vx = 0; s.vy = 0; s.update = () => {};
    s.tail = [{ x: 330, y: 300, t: gameClock - 100 }];
    shootingStars.push(s); window.__s = s;`);
  for (const type of ['mousePressed', 'mouseReleased']) {
    await send('Input.dispatchMouseEvent', { type, x: 400, y: 420, button: 'left', clickCount: 1 });
  }
  assert(await evaluate(`return __s.dead;`) === false, '離れた所で捕まえてしまった');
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

test('タブを切り替えると、選んだタブだけが選ばれた見た目になる', async () => {
  await open();
  const r = await evaluate(`
    document.querySelector('[data-tab="record-tab"]').click();
    await new Promise(r => setTimeout(r, 600));
    return [...document.querySelectorAll('.tab-btn')].map(b => ({ tab: b.dataset.tab, active: b.classList.contains('active'), color: getComputedStyle(b).color, line: getComputedStyle(b, '::after').transform }));`);
  const active = r.filter(t => t.active).map(t => t.tab);
  assert(active.length === 1 && active[0] === 'record-tab', JSON.stringify(r));
  const lit = r.filter(t => t.line !== 'matrix(0, 0, 0, 1, 0, 0)').map(t => t.tab);
  assert(lit.length === 1 && lit[0] === 'record-tab', '下線: ' + JSON.stringify(r));
});

test('破片の工房: 破片で買え、効果が倍率に入り、上限で止まる', async () => {
  await open({ save: JSON.stringify({ shards: 5000, totalShardsEarned: 0 }) });
  const r = await evaluate(`
    const before = getClickMultiplier();
    shopCards.craft.card.click();
    const after = getClickMultiplier();
    const shardsLeft = state.shards;
    for (let i = 0; i < 20; i++) buyShop('drone2');
    return { before, after, shardsLeft, craft: state.shop.craft, drone2: state.shop.drone2, interval: getShopEffect('drone2'), label: shopCards.drone2.cost.textContent };`);
  assert(r.craft === 1 && Math.abs(r.after / r.before - 1.5) < 1e-9, JSON.stringify(r));
  assert(r.shardsLeft === 4995, JSON.stringify(r));
  assert(r.drone2 === 4 && r.interval === 1000 && r.label === 'MAX', JSON.stringify(r));
});

test('超新星爆発: 統計が増え、工房の「記憶」「継承」「結晶化」が効く', async () => {
  await open({ save: JSON.stringify({ totalStardust: 4e6, stardust: 4e6, shop: { memory: 2, inherit: 2, crystal: 5 } }) });
  const r = await evaluate(`
    const expected = Math.floor(15 * Math.sqrt(4) * 2);
    const gain = getPrestigeGain();
    const p = performPrestige();
    await new Promise(r => setTimeout(r, 50));
    document.getElementById('confirm-ok').click();
    await p;
    return { expected, gain, shards: state.shards, stardust: state.stardust, tech: state.tech, prestiges: state.stats.prestiges, best: state.stats.bestPrestige, shop: state.shop.memory };`);
  assert(r.gain === r.expected && r.shards === r.expected, JSON.stringify(r));
  assert(r.stardust === 8000 && r.tech.forecast === 6 && r.tech.lens === 4 && r.tech.wide === 2 && r.tech.net === 0, JSON.stringify(r));
  assert(r.prestiges === 1 && r.best === r.expected && r.shop === 2, JSON.stringify(r));
});

test('実績: 条件を満たすと達成し、生産が上がり、タブに数が出る', async () => {
  await open();
  const r = await evaluate(`
    const before = getSPSMultiplier();
    state.stats.common = 100;
    updateUI();
    return { got: Object.keys(state.achievements), mult: getSPSMultiplier() / before, badge: document.getElementById('record-badge').textContent, toast: document.getElementById('toast').textContent };`);
  assert(r.got.includes('catch1') && r.got.includes('catch100') && r.got.length === 2, JSON.stringify(r));
  assert(Math.abs(r.mult - 1.04) < 1e-9 && r.badge === '2' && r.toast.includes('2 個'), JSON.stringify(r));
  const r2 = await evaluate(`document.querySelector('[data-tab="record-tab"]').click(); return document.getElementById('record-badge').textContent;`);
  assert(r2 === '', 'タブを開いても印が消えない');
});

test('捕まえた流れ星が統計に入る（ドローンの分も）', async () => {
  await open();
  const r = await evaluate(`
    const s1 = new ShootingStar(); s1.rarity = 'rare'; harvestStar(s1, 0, 0);
    const s2 = new ShootingStar(); s2.rarity = 'common'; harvestStar(s2, 0, 0, true);
    return { ...state.stats };`);
  assert(r.rare === 1 && r.common === 1 && r.drone === 1 && r.allTimeStardust > 0, JSON.stringify(r));
});

test('マニフェスト・アイコン・サービスワーカーがそろっている', async () => {
  await open();
  const r = await evaluate(`
    const m = await (await fetch('manifest.webmanifest')).json();
    const desc = document.querySelector('meta[name="description"]').content;
    const og = document.querySelector('meta[property="og:description"]').content;
    const files = ['icon.svg', 'apple-touch-icon.png', 'og-image.png', ...m.icons.map(i => i.src)];
    const missing = [];
    for (const f of files) if (!(await fetch(f)).ok) missing.push(f);
    const reg = await navigator.serviceWorker.ready;
    return { same: m.description === desc && og === desc, title: document.title, name: m.name, maskable: m.icons.some(i => i.purpose === 'maskable'), missing, sw: !!reg.active };`);
  assert(r.same && r.title === r.name && r.maskable && r.sw, JSON.stringify(r));
  assert(r.missing.length === 0, '見つからない: ' + r.missing.join(', '));
});

test('画面に出る文字が、同梱の日本語フォントにすべて入っている', async () => {
  const have = new Set(readFileSync(join(ROOT, 'fonts', 'NotoSansJP-subset.txt'), 'utf8'));
  const used = new Set(['index.html', 'app.js', 'version.json'].map(f => readFileSync(join(ROOT, f), 'utf8')).join(''));
  const missing = [...used].filter(c => c.codePointAt(0) >= 0x80 && !have.has(c));
  assert(missing.length === 0, `フォントに無い文字: ${missing.join('')}（python tools/subset_font.py で作り直す）`);
});

test('同梱のフォントが読み込まれて使われる', async () => {
  await open();
  const r = await evaluate(`
    await document.fonts.ready;
    await Promise.all([document.fonts.load("16px 'Nagareboshi JP'", "星屑"), document.fonts.load("16px Outfit", "123")]);
    const loaded = [...document.fonts].filter(f => f.status === 'loaded').map(f => f.family.replace(/["']/g, ''));
    return { loaded, body: getComputedStyle(document.body).fontFamily };`);
  assert(r.loaded.includes('Nagareboshi JP') && r.loaded.includes('Outfit'), JSON.stringify(r));
  assert(r.body.indexOf('Nagareboshi JP') < r.body.indexOf('Hiragino'), JSON.stringify(r));
});

test('復元した星座と MAX の強化は、押せるボタンの見た目にならない', async () => {
  await open({ save: JSON.stringify({ stardust: 1e9, constellations: { ursamajor: true }, tech: { forecast: 15 } }) });
  const r = await evaluate(`
    const c = constCards.ursamajor, t = techCards.forecast;
    const cbtn = getComputedStyle(c.btn);
    return {
      constTag: c.btn.tagName, constCursor: getComputedStyle(c.card).cursor, constBg: cbtn.backgroundColor, constText: c.btn.textContent.trim(),
      maxCursor: getComputedStyle(t.card).cursor, maxText: t.cost.textContent.trim(), maxLabel: getComputedStyle(t.costLabel).display,
      openCursor: getComputedStyle(constCards.orion.card).cursor };`);
  assert(r.constTag !== 'BUTTON' && r.constCursor === 'default' && r.constBg === 'rgba(0, 0, 0, 0)' && r.constText === '復元済み', JSON.stringify(r));
  assert(r.maxCursor === 'default' && r.maxText === 'MAX' && r.maxLabel === 'none', JSON.stringify(r));
  assert(r.openCursor === 'pointer', '未復元の星座まで押せない見た目になった');
});

test('数の表記: 既定は科学的表記、設定で単位に切り替えられ、保存される', async () => {
  await open();
  const a = await evaluate(`return { n: state.notation, v: [0, 12, 999.9, 1000, 123456, 999999, 1.234e15].map(formatNumber), active: document.querySelector('.seg-btn.active').dataset.notation };`);
  assert(a.n === 'sci' && a.active === 'sci', JSON.stringify(a));
  assert(JSON.stringify(a.v) === JSON.stringify(['0', '12', '999.9', '1.00e3', '1.23e5', '1.00e6', '1.23e15']), JSON.stringify(a.v));
  const b = await evaluate(`
    document.querySelector('[data-notation="suffix"]').click();
    state.stardust = 1.5e15; updateUI();
    return { v: [1000, 123456, 999999, 1.234e15, 1.234e22].map(formatNumber), top: document.getElementById('stardust-val').textContent };`);
  assert(JSON.stringify(b.v) === JSON.stringify(['1K', '123.46K', '1M', '1.23Qa', '1.23e22']), JSON.stringify(b.v));
  assert(b.top === '1.5Qa', b.top);
  await send('Page.reload'); await sleep(900);
  const c = await evaluate(`return { n: state.notation, active: document.querySelector('.seg-btn.active').dataset.notation };`);
  assert(c.n === 'suffix' && c.active === 'suffix', JSON.stringify(c));
});

for (const [w, h, mobile] of [[1366, 768, false], [390, 844, true], [360, 640, true], [667, 375, true]]) {
  test(`${w}x${h}: 数の桁や表記が変わっても、上の枠の大きさと位置が変わらない`, async () => {
    await open({ width: w, height: h, mobile });
    const r = await evaluate(`
      await document.fonts.ready;
      const boxes = () => [...document.querySelectorAll('header .resource-group, #view-mode-btn')].filter(e => e.offsetParent).map(e => { const b = e.getBoundingClientRect(); return [Math.round(b.left), Math.round(b.width), Math.round(b.height)].join(','); }).join(' | ');
      const seen = new Set();
      let maxRight = 0;
      for (const notation of ['sci', 'suffix']) {
        state.notation = notation;
        for (const v of [0, 7, 999.9, 12345, 999999, 1.23e15, 999.99e15, 9.99e20, 8.88e99, 9.99e307]) {
          state.stardust = v; state.shards = v; state.totalShardsEarned = v;
          getSPS = () => v; // 毎秒の表示も同じ値にする
          updateUI();
          seen.add(boxes());
          maxRight = Math.max(maxRight, document.querySelector('header').scrollWidth);
        }
      }
      startMeteorShower(); // 流星群のバッジが出ていても、はみ出さない
      const badge = document.getElementById('meteor-badge').getBoundingClientRect();
      maxRight = Math.max(maxRight, document.querySelector('header').scrollWidth, Math.ceil(badge.right));
      return { seen: [...seen], maxRight, w: innerWidth, scrollW: document.documentElement.scrollWidth };`);
    assert(r.seen.length === 1, '枠が動く: ' + r.seen.join('  /  '));
    assert(r.scrollW <= r.w && r.maxRight <= r.w, '横にはみ出す ' + JSON.stringify(r));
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
