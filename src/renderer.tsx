import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './index.css';

// Global error handler for unhandled promise rejections
window.addEventListener('unhandledrejection', (event) => {
  console.error('Unhandled promise rejection:', event.reason);
  // Prevent the default browser behavior
  event.preventDefault();
});

// Global error handler for uncaught exceptions
window.addEventListener('error', (event) => {
  console.error('Uncaught error:', event.error);
});

// Initialize application
const initializeApp = () => {
  console.log('Starting app initialization...');
  const container = document.getElementById('root');
  if (!container) {
    throw new Error('Root element not found in DOM');
  }

  // Try to load React directly
  try {
    console.log('Attempting to load React directly...');
    const root = createRoot(container);
    root.render(<App />);
    console.log('React loaded successfully!');
    return;
  } catch (error) {
    console.error('React failed to load, falling back to HTML:', error);
  }

  // Fallback to HTML if React fails
  container.innerHTML = `
    <div style="
      padding: 20px; 
      background-color: #ffe6e6; 
      min-height: 100vh;
      font-family: Arial, sans-serif;
      border: 3px solid #ff0000;
    ">
      <h1 style="color: #ff0000; margin-bottom: 20px; font-size: 32px;">
        ⚠️ REACT LOADING FAILED ⚠️
      </h1>
      <p style="color: #000; margin-bottom: 30px; font-size: 18px;">
        Current time: ${new Date().toLocaleTimeString()}
      </p>
      <div style="background-color: #fff; padding: 20px; border-radius: 8px; margin-bottom: 20px;">
        <h2 style="color: #dc3545;">🔧 Debug Information</h2>
        <ul style="line-height: 1.6; font-size: 16px;">
          <li>✅ Webpack dev server is running</li>
          <li>✅ HTML is loading</li>
          <li>✅ JavaScript is executing</li>
          <li>❌ React failed to initialize</li>
          <li>📍 URL: ${window.location.href}</li>
          <li>🕐 Timestamp: ${Date.now()}</li>
        </ul>
      </div>
      <button onclick="location.reload()" style="
        padding: 15px 30px;
        background-color: #007bff;
        color: white;
        border: none;
        border-radius: 5px;
        cursor: pointer;
        font-size: 16px;
        font-weight: bold;
      ">
        Reload Page
      </button>
    </div>
  `;

  console.log('Fallback HTML loaded');
};

// Wait for DOM to be ready
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initializeApp);
} else {
  initializeApp();
}