import { createRoot } from 'react-dom/client'
import './styles.css'
import './phone.ts'
import './notify.ts'
import { boot } from './store.ts'
import App from './ui/App.tsx'

void boot()
createRoot(document.getElementById('root')!).render(<App />)
