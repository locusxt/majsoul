const CACHE = 'majsoul-dev';
const CORE = ['./', './index.html', './tenhou.html', './tenhou.css', './tenhou.js', './hands.json', './tiles.js', './majiang.min.js', './score.js', './score.css', './manifest.webmanifest', './icon-180.png', './icon-512.png'];

self.addEventListener('install', e => {
  e.waitUntil(
    caches.open(CACHE)
      .then(c => c.addAll(CORE.map(u => new Request(u, { cache: 'reload' }))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(ks => Promise.all(ks.filter(k => k.startsWith('majsoul-v') && k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  const url = new URL(e.request.url);
  if (url.origin !== location.origin) return;
  // 模型权重由 opfs_cache.js 流式读取并写入 OPFS，绕过 Service Worker 避免双倍内存/缓存
  if (url.pathname.endsWith('.safetensors') || url.pathname.endsWith('.mikiri')) return;
  // 牌面 SVG 几乎不变：缓存优先；页面与题库：联网优先、断网兜底
  if (url.pathname.includes('/tiles/')) {
    e.respondWith(
      caches.match(e.request).then(r => r || fetch(e.request).then(res => {
        if (res.ok) { const cp = res.clone(); caches.open(CACHE).then(c => c.put(e.request, cp)); }
        return res;
      }))
    );
    return;
  }
  e.respondWith(
    fetch(new Request(e.request, { cache: 'no-cache' })).then(res => {
      if (res.ok) { const cp = res.clone(); caches.open(CACHE).then(c => c.put(e.request, cp)); }
      return res;
    }).catch(() => caches.match(e.request))
  );
});
