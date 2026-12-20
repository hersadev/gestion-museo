// Service worker: permite instalar la web en el teléfono (o en el ordenador) como una aplicación y abrirla aunque
// no haya conexión en ese momento. Solo guarda los archivos de la propia web (HTML, CSS, JS e iconos); los datos
// van y vienen del script de la hoja (otro origen) y aquí no se tocan ni se guardan.
// Siempre se pide primero a la red, así que con conexión se usa la última versión publicada, igual que sin él; la
// copia guardada solo se usa si la red falla.
const CACHE = 'mudem-web';

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

self.addEventListener('fetch', (e) => {
  const pet = e.request;
  const url = new URL(pet.url);
  if (pet.method !== 'GET' || url.origin !== location.origin || !url.protocol.startsWith('http')) return;
  e.respondWith(redPrimero(pet, url));
});

async function redPrimero(pet, url) {
  // Las páginas se guardan todas como la de inicio (la app es una sola página y la ruta va tras el #). Lo demás,
  // sin el ?v=<commit> que añade la publicación, para que cada archivo ocupe un solo sitio en la caché.
  const clave = pet.mode === 'navigate' ? self.registration.scope : url.origin + url.pathname;
  try {
    const res = await fetch(pet);
    if (res.ok && res.type === 'basic' && !res.redirected) {
      const copia = res.clone();
      caches.open(CACHE).then((c) => c.put(clave, copia)).catch(() => {});
    }
    return res;
  } catch (err) {
    const guardada = await caches.match(clave);
    if (guardada) return guardada;
    throw err;
  }
}
