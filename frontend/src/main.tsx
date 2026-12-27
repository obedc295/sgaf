import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './app/App'
import './styles.css'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

// Recuperación segura tras un deploy: si un chunk con hash viejo ya no existe,
// recarga la página una sola vez (evita bucles si no hay red).
const CLAVE_RECARGA_CHUNK = 'sgaf_preload_reload'
window.addEventListener('vite:preloadError', (evento) => {
  evento.preventDefault()
  try {
    if (sessionStorage.getItem(CLAVE_RECARGA_CHUNK) === '1') return
    sessionStorage.setItem(CLAVE_RECARGA_CHUNK, '1')
  } catch {
    // Sin sessionStorage se intenta recargar igualmente.
  }
  window.location.reload()
})

window.addEventListener('load', () => {
  try {
    sessionStorage.removeItem(CLAVE_RECARGA_CHUNK)
  } catch {
    // Sin sessionStorage no hay marca que limpiar.
  }
})

// PWA (D-032): solo en producción y si el navegador soporta service workers.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' }).catch(() => {
      // Sin SW la app sigue funcionando; no es un error fatal.
    })
  })
}
