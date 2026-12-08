// Service worker — deixa o app abrir sem internet.
// Ao publicar uma versão nova, aumente o número abaixo para os celulares baixarem a atualização.
const VERSAO = 'giatf-v1.11.2';
const ARQUIVOS = [
  './', './index.html', './manifest.webmanifest', './supabase-config.js',
  './icons/icon-192.png', './icons/icon-512.png', './icons/icon-maskable-512.png', './icons/apple-touch-icon.png', './icons/favicon-64.png',
  './vendor/chart.umd.js', './vendor/xlsx.core.min.js', './vendor/jspdf.umd.min.js', './vendor/jspdf.plugin.autotable.min.js',
  './vendor/supabase.js'
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSAO).then(c => c.addAll(ARQUIVOS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    // apaga só caches antigos DESTE app (prefixo giatf-): o Calendário IATF usa o mesmo endereço
    .then(ks => Promise.all(ks.filter(k => k.startsWith('giatf-') && k !== VERSAO).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // Supabase: sempre direto na rede (o app tem fila própria)
  if (url.pathname.endsWith('/sw.js')) return; // conferência de versão nova: sempre na rede, sem guardar cópia
  const pagina = req.mode === 'navigate' || url.pathname.endsWith('.html') || url.pathname.endsWith('supabase-config.js');
  if (pagina) {
    // Rede primeiro (pega atualizações); sem internet, usa a cópia guardada
    e.respondWith(fetch(req).then(r => {
      const copia = r.clone(); caches.open(VERSAO).then(c => c.put(req, copia)); return r;
    }).catch(() => caches.match(req).then(r => r || caches.match('./index.html'))));
  } else {
    e.respondWith(caches.match(req).then(r => r || fetch(req).then(resp => {
      const copia = resp.clone(); caches.open(VERSAO).then(c => c.put(req, copia)); return resp;
    })));
  }
});
