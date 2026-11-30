import { openDb } from './db.js';
import { createStore } from './store.js';
import { startApp } from './app.js';
import { el } from './ui/dom.js';

const fileShare = {
  share: navigator.share?.bind(navigator),
  canShare: navigator.canShare?.bind(navigator),
  download(file) {
    const url = URL.createObjectURL(file);
    const link = el('a', { href: url, download: file.name });
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  },
};

/** In locale la cache darebbe file vecchi: lì si attiva solo con `?sw`. */
function registerServiceWorker() {
  const local = ['localhost', '127.0.0.1'].includes(location.hostname);
  if (!('serviceWorker' in navigator) || (local && !new URLSearchParams(location.search).has('sw'))) return;
  navigator.serviceWorker.register('./sw.js').catch((error) => console.error(error));
}

async function start() {
  registerServiceWorker();
  const root = document.querySelector('#app');
  try {
    const store = createStore(await openDb(), { reopen: () => openDb() });
    await store.seedDefaults();
    // Chiede al browser di non cancellare i dati; se rifiuta, l'app funziona lo stesso.
    navigator.storage?.persist?.().catch(() => {});
    startApp({ root, store, fileShare });
  } catch (error) {
    console.error(error);
    root.textContent = "Impossibile aprire i dati. Chiudi e riapri l'app.";
  }
}

start();
