import { Moon, Sun } from '@phosphor-icons/react'
import { useEffect, useState } from 'react'

type Theme = 'light' | 'dark'
const KEY = 'tema'
const device = matchMedia('(prefers-color-scheme: dark)')

export function savedTheme(): Theme | null {
  try {
    const v = localStorage.getItem(KEY)
    return v === 'light' || v === 'dark' ? v : null
  } catch { return null }
}
export function applyTheme(t: Theme | null) {
  if (t) document.documentElement.dataset.theme = t
  else delete document.documentElement.dataset.theme
}

export function ThemeButton({ className }: { className: string }) {
  const [theme, setTheme] = useState<Theme>(savedTheme() ?? (device.matches ? 'dark' : 'light'))
  useEffect(() => {
    const f = () => { if (!savedTheme()) setTheme(device.matches ? 'dark' : 'light') }
    device.addEventListener('change', f)
    return () => device.removeEventListener('change', f)
  }, [])
  const next: Theme = theme === 'dark' ? 'light' : 'dark'
  const Icon = next === 'dark' ? Moon : Sun
  return (
    <button type="button" className={className} onClick={() => {
      setTheme(next)
      applyTheme(next)
      try { localStorage.setItem(KEY, next) } catch { /* Penyimpanan diblokir: tema berlaku sampai tab ditutup. */ }
    }}>
      <Icon size={18} aria-hidden /> {next === 'dark' ? 'Mode gelap' : 'Mode terang'}
    </button>
  )
}
