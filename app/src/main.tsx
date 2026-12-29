import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import CrashScreen from './components/CrashScreen';
import { startSession } from './auth/session';
import { installFocusKeeper } from './focusKeeper';
import { installSaveWatch } from './saveWatch';
import './styles.css';

installSaveWatch();
installFocusKeeper();
// Ask not to be cleared out when the disk runs low: plans and prices live here.
void navigator.storage?.persist?.().catch(() => {});

// App reads which tools are on as it loads, so the saved pass comes first
// (a moment, and no internet).
void startSession()
  .then(() => import('./App'))
  .then(({ default: App }) => {
    createRoot(document.getElementById('root')!).render(
      <StrictMode>
        <CrashScreen>
          <App />
        </CrashScreen>
      </StrictMode>,
    );
  });
