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
  axios.defaults.baseURL = rawApiUrl;
} else if (import.meta.env.PROD) {
  console.error('[Auralis] VITE_API_URL is not configured for this production build. API requests will target the frontend origin.');
}
axios.defaults.timeout = 20000;

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
)
