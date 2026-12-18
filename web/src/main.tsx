import '@fontsource-variable/atkinson-hyperlegible-next'
import './styles.css'
import { createRoot } from 'react-dom/client'
import { App } from './App.tsx'
import { applyTheme, savedTheme } from './theme.tsx'

applyTheme(savedTheme())
createRoot(document.getElementById('root')!).render(<App />)
