import React from 'react'
import { createRoot, hydrateRoot } from 'react-dom/client'
import { inject } from '@vercel/analytics'
import App from './App'
import './styles.css'

// Vercel Web Analytics: page views, including client-side route changes.
inject()

const root = document.getElementById('root')
const app = (
  <React.StrictMode>
    <App />
  </React.StrictMode>
)

// Server-rendered routes hydrate in place; Vite's client-only fallback still works.
if (root.hasChildNodes()) {
  hydrateRoot(root, app)
} else {
  createRoot(root).render(app)
}
