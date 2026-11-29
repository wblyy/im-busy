/**
 * Entry point: boot the app, then register the service worker for offline use.
 *
 * The SW is only registered in the top-level window — inside an iframe it would
 * register against the embedder's scope and do nothing useful.
 */
import './styles/main.css'
import { App } from './app.js'

const app = new App()
app.mount()

if ('serviceWorker' in navigator && window.top === window.self) {
  const swUrl = `${import.meta.env.BASE_URL}sw.js`
  navigator.serviceWorker.register(swUrl).catch(() => {
    /* offline support is a bonus, never a hard requirement */
  })
}
