import React from 'react'

import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
// Load Bootstrap first so Cadence styles can override its defaults.
import 'bootstrap/dist/css/bootstrap.min.css'
import './index.css'
import App from './App.jsx'

// The root element in index.html is where React mounts the whole app.
createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
