import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import { ErrorBoundary } from './components/common/ErrorBoundary';
import { installDeviceScale } from './utils/deviceScale';
import { installPopupScrollLock } from './utils/popupScrollLock';
import { installKeyboardSettle } from './utils/keyboardSettle';

installDeviceScale();
installPopupScrollLock();
installKeyboardSettle();

// App files for offline use. Production only, so development and previews never serve stale code.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    void navigator.serviceWorker.register('/sw.js').catch(() => undefined);
  });
}

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary area="baeblove" fullScreen>
    <App />
  </ErrorBoundary>
);
