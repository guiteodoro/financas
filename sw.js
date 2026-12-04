/* Service worker: deixa o app funcionando sem internet e mostra lembretes. */
const VERSAO = 'v1.9.0'; // mude este número sempre que publicar uma atualização
const CACHE = 'financas-' + VERSAO;
const ARQUIVOS = [
  './', './index.html', './styles.css', './app.js', './cofrinhos.js', './contas.js', './sync.js', './plano.js', './manifest.webmanifest', './fonts/inter.woff2',
  './icons/icon.svg', './icons/icon-192.png', './icons/icon-512.png', './icons/icon-maskable-512.png', './icons/apple-touch-icon.png'
];

self.addEventListener('install', e => {
  // cache: 'reload' ignora a cópia guardada pelo navegador e busca os arquivos novos no servidor
  e.waitUntil(caches.open(CACHE).then(c => Promise.all(ARQUIVOS.map(u =>
    fetch(new Request(u, { cache: 'reload' })).then(r => { if (!r.ok) throw new Error(u); return c.put(u, r); })
  ))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(ks => Promise.all(ks.filter(k => k.startsWith('financas-') && k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

/* Com internet: sempre a versão mais nova do servidor. Sem internet: a cópia salva. */
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const chave = req.mode === 'navigate' ? './index.html' : req;
    try {
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), 4000);
      const r = await fetch(req, { cache: 'no-cache', signal: ctrl.signal });
      clearTimeout(t);
      if (r && r.ok && r.type === 'basic') cache.put(chave, r.clone());
      return r;
    } catch (err) {
      const salvo = (await cache.match(chave, { ignoreSearch: true })) || (req.mode === 'navigate' && await cache.match('./'));
      return salvo || new Response('Sem conexão', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
    }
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
