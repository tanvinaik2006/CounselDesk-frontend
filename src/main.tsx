import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { probeAll } from './api/engines'
import { startSeason } from './fallback/season'
import App from './App.tsx'
import './index.css'

probeAll()
startSeason()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </StrictMode>,
)
