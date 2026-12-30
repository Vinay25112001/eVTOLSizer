import React from 'react'
import ReactDOM from 'react-dom/client'
import Root from './classes/Root.jsx'
import { StageBadge } from './ui/StageBadge.jsx'

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <Root />
    <StageBadge />
  </React.StrictMode>
)
