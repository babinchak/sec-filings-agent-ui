import '@radix-ui/themes/styles.css' // MUST be first: Radix reset + tokens + components
import './assets/theme.css' // our minimal overrides (after Radix)

import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
)
