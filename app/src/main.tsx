import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import CrashScreen from './components/CrashScreen';
import { installSaveWatch } from './saveWatch';
import './styles.css';

installSaveWatch();
// Ask not to be cleared out when the disk runs low: plans and prices live here.
void navigator.storage?.persist?.().catch(() => {});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <CrashScreen>
      <App />
    </CrashScreen>
  </StrictMode>,
);
