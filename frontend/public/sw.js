/* D-032: solo-shell. Cachea el armazón y estáticos; la API siempre va a red. */
const CACHE = 'sgaf-shell-v2'
const ESTATICOS = [
  '/',
  '/index.html',
  '/manifest.webmanifest',
  '/icono.svg',
  '/icono-192.png',
  '/icono-512.png',
]

self.addEventListener('install', (evento) => {
  evento.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(ESTATICOS))
      .then(() => self.skipWaiting()),
  )
})

self.addEventListener('activate', (evento) => {
  evento.waitUntil(
    caches
      .keys()
      .then((claves) =>
        Promise.all(claves.filter((c) => c !== CACHE).map((c) => caches.delete(c))),
      )
      .then(() => self.clients.claim()),
  )
})

self.addEventListener('fetch', (evento) => {
  const peticion = evento.request
  if (peticion.method !== 'GET') return
  const url = new URL(peticion.url)
  if (url.origin !== self.location.origin) return

  // La API nunca se cachea en el SW: los datos de lectura se persisten en
  // TanStack Query (aislados por junta) y las escrituras requieren red.
  if (url.pathname.startsWith('/api/')) return

  // Navegación SPA: network-first con respaldo a /index.html sin conexión.
  if (peticion.mode === 'navigate') {
    evento.respondWith(
      fetch(peticion)
        .then((respuesta) => {
          if (respuesta.ok) {
            const clon = respuesta.clone()
            caches.open(CACHE).then((cache) => cache.put('/index.html', clon))
          }
          return respuesta
        })
        .catch(() => caches.match('/index.html').then((c) => c || caches.match('/'))),
    )
    return
  }

  // Stale-while-revalidate para estáticos: responde caché si hay y
  // actualiza en segundo plano.
  evento.respondWith(
    caches.match(peticion).then((cacheado) => {
      const red = fetch(peticion)
        .then((respuesta) => {
          if (respuesta.ok) {
            const clon = respuesta.clone()
            caches.open(CACHE).then((cache) => cache.put(peticion, clon))
          }
          return respuesta
        })
        .catch(() => cacheado)
      return cacheado || red
    }),
  )
})
