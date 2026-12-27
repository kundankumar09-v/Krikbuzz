import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App.jsx'
import './index.css'

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
)

// Register service worker for PWA offline support (scorecard, balls, shell)
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register('/sw.js')
      .then((registration) => {
        if (!registration) return
        console.log('Krikbuzz SW registered:', registration.scope);
        // Prompt install when available
        let deferredPrompt;
        window.addEventListener('beforeinstallprompt', (e) => {
          e.preventDefault();
          deferredPrompt = e;
          window.__krikbuzzInstallPrompt = deferredPrompt;
        });
      })
      .catch((err) => console.error('Krikbuzz SW registration failed:', err));
  });
}
