import './styles/main.css';
import './styles/game.css';
import './styles/screens.css';
import { App } from './ui/App';

const container = document.getElementById('app');
if (!container) throw new Error('#app introuvable');

const app = new App(container);
app.start();

// Exposed for debugging, QA automation and manual inspection.
(window as unknown as { __PULSE_APP__: App }).__PULSE_APP__ = app;

async function setupPwa(): Promise<void> {
  try {
    await navigator.serviceWorker.register('./sw.js');
    const reg = await navigator.serviceWorker.ready;
    // Warm all songs + gameplay visuals for offline play, except on save-data or 2G.
    const conn = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
    const light = !conn?.saveData && !/2g/.test(conn?.effectiveType ?? '');
    if (light) reg.active?.postMessage({ type: 'PULSE_WARM' });
    // Ask the browser to keep the offline cache (granted silently based on usage).
    if (navigator.storage?.persist) void navigator.storage.persist().catch(() => undefined);
  } catch (err) {
    console.warn('[pwa] service worker registration failed', err);
  }
}

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    void setupPwa();
  });
}
