// Caché básica para abrir la app sin conexión (las tareas viven en localStorage).
const CACHE = 'alianza-tareas-v3';
const FILES = ['./', 'index.html', 'styles.css', 'app.js', 'manifest.webmanifest', 'brand/alianza-logo.webp', 'brand/alianza-simbolo.webp', 'brand/alianza-icono.png', 'brand/alianza-icono-512.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES))));
self.addEventListener('activate', e => e.waitUntil(
  caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
));
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  e.respondWith(fetch(e.request).then(r => {
    const copy = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); return r;
  }).catch(() => caches.match(e.request)));
});
