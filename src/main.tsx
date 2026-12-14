import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import { installDeviceScale } from './utils/deviceScale';

installDeviceScale();

createRoot(document.getElementById('root')!).render(<App />);
