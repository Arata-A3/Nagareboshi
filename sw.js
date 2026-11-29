// 星屑の観測者のサービスワーカー
// ネットワーク優先（更新がすぐ届くように）。つながらないときだけ保存しておいた分を使う。
// 保存するファイルの一覧や保存の仕方を変えたら CACHE の番号を上げる。
const CACHE = 'nagareboshi-v2';
const FILES = [
  './',
  'index.html',
  'style.css',
  'app.js',
  'version.json',
  'manifest.webmanifest',
  'icon.svg',
  'icon-192.png',
  'fonts/Outfit-latin.woff2',
  'fonts/NotoSansJP-subset.woff2'
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting()));
});

// 同じドメイン（arata-a3.github.io）のほかのアプリや PPP と保存場所を共有しているので、自分の名前で始まる古い保存だけを消す
self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k.startsWith('nagareboshi-') && k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  // ブラウザが持っている古い分を使わずに取りに行く（新しい HTML と古い CSS が混ざらないように）
  const fresh = req.mode === 'navigate'
    ? new Request(req.url, { cache: 'no-cache', credentials: 'same-origin' })
    : new Request(req, { cache: 'no-cache' });
  e.respondWith(
    fetch(fresh)
      .then(res => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then(c => c.put(req, copy));
        }
        return res;
      })
      .catch(() => caches.match(req, { ignoreSearch: true }))
  );
});
