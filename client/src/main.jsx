import './install.js'; // first: catch the browser's install offer as early as possible
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { AuthProvider } from './auth.jsx';
import { ToastProvider } from './components/ui.jsx';
import InstallBanner from './components/InstallBanner.jsx';
import { InstallSheetHost } from './components/InstallSheet.jsx';
import App from './App.jsx';
import './styles.css';
import './dashboard.css';
import './premium.css';
import './media.css';
import './roles.css';
import './desktop.css';
import './theme.css'; // theme colours override everything above
import './spacious.css'; // last: roomier spacing and clearer text on phones
import './mobile.css'; // phone redesign, loaded last
import { applyTheme, getTheme } from './theme.js';

applyTheme(getTheme());

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <BrowserRouter>
      <AuthProvider>
        <ToastProvider>
          <App />
          <InstallBanner />
          <InstallSheetHost />
        </ToastProvider>
      </AuthProvider>
    </BrowserRouter>
  </StrictMode>
);

// Service worker makes the app installable (full-screen, own icon)
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}));
}
