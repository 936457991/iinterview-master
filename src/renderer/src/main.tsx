import '@ant-design/v5-patch-for-react-19'
import 'antd/dist/reset.css'
import './assets/main.css'
import './i18n'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import ToolboxPanel from './components/ToolboxPanel'
import { AppearanceProvider } from './contexts/Appearance'

const toolbox = window.api && location.hash === '#toolbox'
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AppearanceProvider>{toolbox ? <ToolboxPanel /> : <App />}</AppearanceProvider>
  </StrictMode>
)
