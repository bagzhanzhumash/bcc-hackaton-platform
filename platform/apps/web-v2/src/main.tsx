import React from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
// Шрифты — локально из пакетов (демо может идти офлайн, без CDN).
import '@fontsource-variable/onest';
import '@fontsource-variable/jetbrains-mono';
import './styles/index.css';
import { TooltipProvider } from './components/ui';
import { App } from './App';

createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <BrowserRouter>
      <TooltipProvider delayDuration={250}>
        <App />
      </TooltipProvider>
    </BrowserRouter>
  </React.StrictMode>,
);
