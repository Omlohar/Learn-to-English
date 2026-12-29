import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import { UiLangProvider } from './engine/uiLang.tsx';
import './index.css';

if (typeof window !== 'undefined') {
  window.addEventListener('vite:preloadError', () => {
    try {
      const key = 'padhoguide_chunk_reload_v1';
      if (!sessionStorage.getItem(key)) {
        sessionStorage.setItem(key, '1');
        window.location.reload();
      }
    } catch {
      // ignore storage errors
    }
  });
}

if (
  typeof window !== 'undefined' &&
  !(window as unknown as { __SINGLE_FILE_HTML__?: boolean }).__SINGLE_FILE_HTML__ &&
  window.location.protocol !== 'file:'
) {
  registerSW({
    immediate: true,
    onRegisterError() {
      // App still runs normally even if Service Worker registration fails
    },
  });
}

createRoot(document.getElementById('root')!).render(
  <UiLangProvider>
    <App />
  </UiLangProvider>
);
