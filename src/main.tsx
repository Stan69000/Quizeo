/**
 * Entry point for Quizeo React application
 */

import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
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
    {isWeb ? <WebGate><App /></WebGate> : <App />}
  </React.StrictMode>,
);
