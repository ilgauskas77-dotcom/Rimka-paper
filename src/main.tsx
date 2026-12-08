import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import {ErrorBoundary, clearCachesAndReload} from './components/ErrorBoundary.tsx';
import {installViewportZoomGuard} from './utils/viewport.ts';
import './index.css';

installViewportZoomGuard();

function isStylesheetReady(): boolean {
  try {
    const val = window
      .getComputedStyle(document.documentElement)
      .getPropertyValue('--rs-css-loaded')
      .trim();
    return val === '1';
  } catch {
    return true;
  }
}

window.addEventListener('vite:preloadError', (event) => {
  event.preventDefault();
  const last = Number(sessionStorage.getItem('rs_chunk_reload_at') || '0');
  if (Date.now() - last > 15000) {
    sessionStorage.setItem('rs_chunk_reload_at', String(Date.now()));
    void clearCachesAndReload();
  }
});

if (import.meta.env.PROD && !isStylesheetReady()) {
  const last = Number(sessionStorage.getItem('rs_css_reload_at') || '0');
  if (Date.now() - last > 15000) {
    sessionStorage.setItem('rs_css_reload_at', String(Date.now()));
    void clearCachesAndReload();
  }
}

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary>
    <App />
  </ErrorBoundary>
);
