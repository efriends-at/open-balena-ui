import 'core-js/stable';
import 'regenerator-runtime/runtime';

import React from 'react';
import ReactDOM from 'react-dom/client';
import process from 'process';
import { Buffer } from 'buffer';
import './index.css';
import App from './App';
import { language } from './i18n';

if (typeof globalThis.process === 'undefined') {
  (globalThis as typeof globalThis & { process: typeof process }).process = process;
}

if (typeof globalThis.Buffer === 'undefined') {
  (globalThis as typeof globalThis & { Buffer: typeof Buffer }).Buffer = Buffer;
}

// The app used hash URLs (/#/device/1/show) before; keep old bookmarks and links working by turning the
// hash route into the path (also /devices/<uuid>/summary#/device/1/show -> /device/1/show).
if (window.location.hash.startsWith('#/')) {
  window.history.replaceState(window.history.state, '', window.location.hash.slice(1));
}

document.documentElement.lang = language;

const container = document.getElementById('root');

if (!container) {
  throw new Error('Failed to find the root element');
}

const root = ReactDOM.createRoot(container);

root.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
