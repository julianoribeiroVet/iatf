/* Gestão Reprodutiva IATF — funciona sem internet e avisa quando há versão nova */
const VERSAO = 'gi-v__VERSAO__';
const ARQUIVOS = __ARQUIVOS__;
self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSAO).then(c => c.addAll(ARQUIVOS.map(u => new Request(u, { cache: 'reload' })))));
});
self.addEventListener('message', e => { if (e.data === 'atualizar') self.skipWaiting(); });
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('gi-v') && k !== VERSAO).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== 'GET' || u.origin !== location.origin) return; // nuvem (Supabase) vai direto
  e.respondWith(caches.open(VERSAO).then(c => c.match(r, { ignoreSearch: true }).then(achou => {
    if (achou) return achou;
    return fetch(r).then(resp => { if (resp.ok && u.pathname.startsWith(new URL('./', location).pathname)) c.put(r, resp.clone()); return resp; })
      .catch(() => r.mode === 'navigate' ? c.match('./') : Response.error());
  })));
});
