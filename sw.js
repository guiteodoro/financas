/* Service worker: deixa o app funcionando sem internet e mostra lembretes. */
const VERSAO = 'v1.0.1'; // mude este número sempre que publicar uma atualização
const CACHE = 'financas-' + VERSAO;
const ARQUIVOS = [
  './', './index.html', './styles.css', './app.js', './manifest.webmanifest',
  './icons/icon.svg', './icons/icon-192.png', './icons/icon-512.png', './icons/icon-maskable-512.png', './icons/apple-touch-icon.png'
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(ARQUIVOS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(ks => Promise.all(ks.filter(k => k.startsWith('financas-') && k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

/* Primeiro o que está salvo (rápido e offline); atualiza em segundo plano. */
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const salvo = req.mode === 'navigate'
      ? (await cache.match('./index.html')) || (await cache.match('./'))
      : await cache.match(req, { ignoreSearch: true });
    const rede = fetch(req).then(r => {
      if (r && r.ok && r.type === 'basic') cache.put(req.mode === 'navigate' ? './index.html' : req, r.clone());
      return r;
    }).catch(() => null);
    if (salvo) { e.waitUntil(rede); return salvo; }
    return (await rede) || new Response('Sem conexão', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
  })());
});

/* ---------- lembretes em segundo plano (Android/Chrome com app instalado) ---------- */
function idb() {
  return new Promise((res, rej) => {
    const r = indexedDB.open('financas-familia', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('kv');
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
async function idbGet(k) {
  const db = await idb();
  return new Promise((res, rej) => { const q = db.transaction('kv').objectStore('kv').get(k); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); });
}
async function idbSet(k, v) {
  const db = await idb();
  return new Promise((res, rej) => { const tx = db.transaction('kv', 'readwrite'); tx.objectStore('kv').put(v, k); tx.oncomplete = res; tx.onerror = () => rej(tx.error); });
}
const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

async function verificarLembretes() {
  const hoje = iso(new Date());
  const amanhaD = new Date(); amanhaD.setDate(amanhaD.getDate() + 1);
  const amanha = iso(amanhaD);
  if ((await idbGet('notificadoEm')) === hoje) return;
  const itens = ((await idbGet('lembretes')) || []).filter(x => x.data <= amanha);
  if (!itens.length) return;
  const corpo = itens.map(x => `${x.data === hoje ? 'Hoje' : x.data < hoje ? 'Vencido' : 'Amanhã'}: ${x.texto}`).join('\n');
  await self.registration.showNotification('Vencimentos', { body: corpo, icon: 'icons/icon-192.png', badge: 'icons/icon-192.png', tag: 'financas-vencimentos' });
  await idbSet('notificadoEm', hoje);
}

self.addEventListener('periodicsync', e => {
  if (e.tag === 'lembretes') e.waitUntil(verificarLembretes().catch(() => {}));
});

self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil((async () => {
    const lista = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const c of lista) { if ('focus' in c) return c.focus(); }
    return self.clients.openWindow('./');
  })());
});
