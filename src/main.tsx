import { installMapGetOrInsertPolyfills } from './utils/mapPolyfill';
installMapGetOrInsertPolyfills();

import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { AppErrorBoundary } from './components/common/AppErrorBoundary.tsx';
import './index.css';

createRoot(document.getElementById('root')!).render(
  <AppErrorBoundary boundaryName="Uygulama Kökü" variant="root">
    <App />
  </AppErrorBoundary>
);
