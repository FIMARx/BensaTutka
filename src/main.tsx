import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { PAGES } from './components/pages';
import { prepareForLater } from './services/loadAhead';
import { removeObsoleteData } from './services/storage';
import './hooks/useInstall'; // listens for the browser's offer from the first moment
import './styles/index.css';

// Register the service worker in production builds. The page's 'load' event waits for every last
// image and font, so a hung one must not keep the offline copy from being made.
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  const register = () => void navigator.serviceWorker.register('/sw.js').catch(() => undefined);
  window.addEventListener('load', register, { once: true });
  window.setTimeout(register, 4000);
}

removeObsoleteData();
try {
  sessionStorage.removeItem('bt:reloaded');
} catch {
  // ignore storage errors
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);

if (import.meta.env.PROD) {
  window.setTimeout(() => void prepareForLater(Object.values(PAGES)), 3000);
  window.setTimeout(() => {
    void import('./services/errorReporter').then((m) => m.initErrorReporting()).catch(() => undefined);
  }, 1500);
}
