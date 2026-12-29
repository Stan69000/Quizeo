/**
 * Entry point for Quizeo React application
 */

import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { PublicDemo } from './components/party/PublicDemo';
import { WebGate } from './components/WebGate';
import { isWeb } from './lib/platform';

// Get or create root element
const rootElement = document.getElementById('root');
if (!rootElement) {
  throw new Error('Root element not found');
}

// Render app
ReactDOM.createRoot(rootElement).render(
  <React.StrictMode>
    {isWeb && /^\/demo\/?$/.test(window.location.pathname) ? <PublicDemo /> : isWeb ? <WebGate><App /></WebGate> : <App />}
  </React.StrictMode>,
);
