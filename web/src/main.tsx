import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router';
import { registerSW } from 'virtual:pwa-register';
import { App } from './App';
import { AppProviders } from './AppProviders';
import { createBackendFromEnv } from './services';
import './index.css';

registerSW({ immediate: true });

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <AppProviders backend={createBackendFromEnv()}>
        <App />
      </AppProviders>
    </BrowserRouter>
  </StrictMode>,
);
