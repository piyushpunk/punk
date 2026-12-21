import React from 'react'
import ReactDOM from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import App from './App'
import { StoreProvider } from './context/StoreContext'
import { CurrencyProvider } from './context/CurrencyContext'
import './index.css'

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <BrowserRouter>
      <StoreProvider>
        <CurrencyProvider>
          <App />
        </CurrencyProvider>
      </StoreProvider>
    </BrowserRouter>
  </React.StrictMode>,
)
