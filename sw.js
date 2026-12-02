const CACHE = 'c172smart-v29';
const FILES = ['./', 'index.html', 'style.css', 'app.js', 'modelos.js', 'aerodromos.js', 'ruta.js', 'plan.js', 'viento.js', 'viaje.js', 'pvopdf.js', 'pvo.js', 'mapa.js', 'mapa-ui.js', 'inicio.js', 'calculadoras.js', 'vendor/leaflet/leaflet.js', 'vendor/leaflet/leaflet.css', 'data/aerodromos.json', 'data/espacios.json', 'data/canales.json', 'data/rutas_visuales.json', 'data/procedimientos.json', 'data/referencias.json', 'manifest.webmanifest', 'icon.svg'];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES))));
self.addEventListener('activate', e => e.waitUntil(
  caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k))))));
// Red primero (para recibir actualizaciones); si no hay conexión, usa la copia guardada.
// El viento en vivo (Open-Meteo) nunca se guarda ni se sirve de la copia: un pronóstico viejo no puede pasar por reciente.
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || /(^|\.)open-meteo\.com$/.test(new URL(e.request.url).hostname)) return;
  e.respondWith(
    fetch(e.request).then(r => {
      const copy = r.clone();
      caches.open(CACHE).then(c => c.put(e.request, copy));
      return r;
    }).catch(() => caches.match(e.request)));
});
