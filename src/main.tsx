import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource/plus-jakarta-sans/400.css';
import '@fontsource/plus-jakarta-sans/500.css';
import '@fontsource/plus-jakarta-sans/600.css';
import '@fontsource/plus-jakarta-sans/700.css';
import '@fontsource/plus-jakarta-sans/800.css';
import './index.css';
import './styles/marrakech.css';
import './styles/admin-pro.css';
import App from './App.tsx';
import { ToastProvider } from './components/ToastSystem.tsx';
import { ConfirmProvider } from './components/ConfirmDialog.tsx';

// Register Service Worker in production for full installable PWA + offline fallback
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register('/sw.js', { scope: '/' })
      .then((reg) => {
        if (reg.waiting) {
          window.dispatchEvent(new CustomEvent('mh-sw-update', { detail: reg.waiting }));
        }
        reg.addEventListener('updatefound', () => {
          const next = reg.installing;
          if (!next) return;
          next.addEventListener('statechange', () => {
            if (next.state === 'installed' && navigator.serviceWorker.controller) {
              window.dispatchEvent(new CustomEvent('mh-sw-update', { detail: next }));
            }
          });
        });
      })
      .catch(() => {
        // Ignore SW registration failures in restricted browsers
      });
  });
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ToastProvider>
      <ConfirmProvider>
        <App />
      </ConfirmProvider>
    </ToastProvider>
  </StrictMode>
);
