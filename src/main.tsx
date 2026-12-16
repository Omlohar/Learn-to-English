import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';

if (
  typeof window !== 'undefined' &&
  !(window as unknown as { __SINGLE_FILE_HTML__?: boolean }).__SINGLE_FILE_HTML__ &&
  window.location.protocol !== 'file:'
) {
  registerSW({ immediate: true });
}

createRoot(document.getElementById('root')!).render(<App />);
