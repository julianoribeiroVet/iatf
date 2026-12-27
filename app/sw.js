/* Gestão Reprodutiva IATF — funciona sem internet e avisa quando há versão nova */
const VERSAO = 'gi-v1.0.1';
const ARQUIVOS = [
 "./",
 "bridge.js",
 "icons/apple-touch-icon.png",
 "icons/favicon-64.png",
 "icons/icon-192.png",
 "icons/icon-512.png",
 "icons/icon-maskable-512.png",
 "index.html",
 "m/estacao/icon-180.png",
 "m/estacao/icon-192.png",
 "m/estacao/icon-512.png",
 "m/estacao/index.html",
 "m/estoque/app.css",
 "m/estoque/core.js",
 "m/estoque/index.html",
 "m/estoque/integrado.js",
 "m/estoque/logo.js",
 "m/estoque/relatorios.js",
 "m/estoque/ui.js",
 "m/gav/index.html",
 "m/lotes/icons/apple-touch-icon.png",
 "m/lotes/icons/favicon-64.png",
 "m/lotes/icons/icon-192.png",
 "m/lotes/icons/icon-512.png",
 "m/lotes/icons/icon-maskable-512.png",
 "m/lotes/index.html",
 "m/lotes/manifest.webmanifest",
 "m/lotes/supabase-config.js",
 "m/seed.json",
 "m/shim.js",
 "manifest.webmanifest",
 "vendor/chart.umd.js",
 "vendor/html2canvas.min.js",
 "vendor/jspdf.plugin.autotable.min.js",
 "vendor/jspdf.umd.min.js",
 "vendor/pdf.min.js",
 "vendor/pdf.worker.min.js",
 "vendor/qrcode.js",
 "vendor/supabase.js",
 "vendor/xlsx.core.min.js",
 "versao.txt"
];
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
