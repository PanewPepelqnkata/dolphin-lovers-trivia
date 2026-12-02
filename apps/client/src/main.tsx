import React from 'react';
import ReactDOM from 'react-dom/client';
import '@fontsource-variable/montserrat';
import '@fontsource-variable/cormorant-garamond';
import './styles/theme.css';
import './styles/premium-world.css';
import './styles/premium-screens.css';
import './styles/premium.css';
import { App } from './App.js';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
