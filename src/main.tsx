import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import { installDeviceScale } from './utils/deviceScale';
import { installPopupScrollLock } from './utils/popupScrollLock';

installDeviceScale();
installPopupScrollLock();

createRoot(document.getElementById('root')!).render(<App />);
