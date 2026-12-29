import React from 'react'
import ReactDOM from 'react-dom/client'
import axios from 'axios'
import App from './App.jsx'
import './index.css'
import './workspace.css'
import './motion.css'

import { apiOrigin } from './utils/apiOrigin.js'

const endpoint = apiOrigin(import.meta.env.VITE_API_URL, window.location.origin);
if (endpoint) axios.defaults.baseURL = endpoint;
axios.defaults.timeout = 20000;

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
)
