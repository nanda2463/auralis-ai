import React from 'react'
import ReactDOM from 'react-dom/client'
import axios from 'axios'
import App from './App.jsx'
import './index.css'

// Production: set VITE_API_URL in Netlify env vars (e.g. https://auralisai.onrender.com)
const rawApiUrl = import.meta.env.VITE_API_URL
  ? String(import.meta.env.VITE_API_URL).trim().replace(/\/+$/, '').replace(/\/api$/i, '')
  : '';

if (rawApiUrl) {
  try {
    const parsedUrl = new URL(rawApiUrl);
    if (parsedUrl.protocol !== 'http:' && parsedUrl.protocol !== 'https:') {
      throw new Error(`Unsupported protocol: ${parsedUrl.protocol}`);
    }
    axios.defaults.baseURL = rawApiUrl;
  } catch (err) {
    console.error('[Auralis] Invalid VITE_API_URL configuration:', err?.message || rawApiUrl);
  }
} else if (import.meta.env.PROD) {
  console.error('[Auralis] VITE_API_URL is not configured for this production build. API requests cannot reach the backend.');
}
axios.defaults.timeout = 20000;

console.info('[Auralis][API Config]', {
  isProd: import.meta.env.PROD,
  hasViteApiUrl: Boolean(import.meta.env.VITE_API_URL),
  resolvedApiBaseUrl: rawApiUrl || null,
  axiosBaseUrlSet: Boolean(axios.defaults.baseURL),
});

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
)
