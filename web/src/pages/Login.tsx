import { Eye, EyeSlash } from '@phosphor-icons/react'
import { useState, type CSSProperties } from 'react'
import { LogoMark, Wordmark } from '../brand.tsx'
import { FormError } from '../components/Modal.tsx'
import { api } from '../lib.tsx'

const HEX = [0, 1, 2, 3, 4, 5].map((i) => { const a = Math.PI / 3 * i - Math.PI / 2; return `${(50 + 46 * Math.cos(a)).toFixed(1)},${(50 + 46 * Math.sin(a)).toFixed(1)}` }).join(' ')
// Susunan tetap (bukan acak tiap muat): petak 6 x 4, kecuali tengah tempat form, digeser sedikit per petak.
const COLORS = ['#2760ED', '#00B2DA', '#5B8DEF', '#213F82', '#00B2DA', '#FB751C']
const FLOAT = Array.from({ length: 24 }, (_, i) => {
  const col = i % 6, row = Math.floor(i / 6)
  const r = (k: number) => ((Math.sin(i * 12.9898 + k * 78.233) * 43758.5453) % 1 + 1) % 1
  const x = col * 16.6 + r(1) * 10, y = row * 25 + r(2) * 14
  const big = r(3) > 0.6
  return {
    x, y, size: big ? 120 + r(4) * 140 : 36 + r(4) * 60, color: COLORS[i % COLORS.length]!, fill: !big && r(5) > 0.4,
    lama: 14 + r(6) * 14, dx: (r(7) - 0.5) * 240, dy: (r(8) - 0.5) * 240, putar: (r(9) - 0.5) * 140,
  }
}).filter((h) => !(h.x > 30 && h.x < 66 && h.y > 22 && h.y < 70))

/** Latar halaman masuk. Hanya hiasan, jadi disembunyikan dari pembaca layar. */
const Backdrop = () => (
  <div aria-hidden className="memudar pointer-events-none fixed inset-0 -z-10 overflow-hidden [--skala:0.5] sm:[--skala:0.8] lg:[--skala:1]">
    {FLOAT.map(({ x, y, size, color, lama, dx, dy, putar, fill }, i) => (
      <svg key={i} viewBox="0 0 100 100" className={'melayang absolute ' + (fill ? 'opacity-40' : 'opacity-30')}
        style={{ left: `${x}%`, top: `${y}%`, width: `calc(${size}px * var(--skala))`, height: `calc(${size}px * var(--skala))`, color, '--lama': `${lama}s`, '--tunda': `${-i * 3}s`, '--dx': `${dx}px`, '--dy': `${dy}px`, '--putar': `${putar}deg` } as CSSProperties}>
        <polygon points={HEX} fill={fill ? 'currentColor' : 'none'} fillOpacity={0.5} stroke="currentColor" strokeWidth={fill ? 0 : 4} strokeLinejoin="round" />
      </svg>
    ))}
  </div>
)

export function Login({ onDone, initialError }: { onDone: (fails: number) => void; initialError: string }) {
  const [password, setPassword] = useState('')
  const [show, setShow] = useState(false)
  const [error, setError] = useState(initialError)
  const [busy, setBusy] = useState(false)
  return (
    <main className="relative isolate grid min-h-dvh place-items-center bg-ground px-5 py-10">
      <Backdrop />
      <form className="grid w-full max-w-sm gap-5" onSubmit={async (e) => {
        e.preventDefault()
          setBusy(true)
          setError('')
          try {
            const { fails } = await api<{ fails: number }>('POST', '/login', { password })
            // Cookie Secure tidak tersimpan kalau halaman dibuka lewat HTTP biasa.
            const { ok } = await api<{ ok: boolean }>('GET', '/session')
            if (ok) return onDone(fails)
            setError('Password benar, tapi browser menolak sesinya. Buka aplikasi lewat HTTPS.')
          } catch (x) { setError((x as Error).message) }
          setBusy(false)
        }}>
        <div className="mb-3 grid justify-items-center gap-4 text-center">
          <LogoMark className="muncul-logo size-16" />
        <div>
          <h1 className="muncul [--urut:2]"><Wordmark className="text-3xl" soft="text-soft" /></h1>
          <p className="muncul mt-2 text-soft [--urut:3]">Masukkan password untuk melanjutkan.</p>
        </div>
      </div>
        <div className="muncul [--urut:4]">
          <label htmlFor="password" className="field-label">Password</label>
          <div className="relative">
            <input id="password" type={show ? 'text' : 'password'} className="field min-h-12! pr-12" autoComplete="current-password" autoFocus required
              value={password} onChange={(e) => setPassword(e.target.value)} />
            <button type="button" className="absolute inset-y-1 right-1 grid w-10 cursor-pointer place-items-center rounded-md text-soft transition-colors hover:text-brand"
              aria-label={show ? 'Sembunyikan password' : 'Tampilkan password'} onClick={() => setShow((s) => !s)}>
              {show ? <EyeSlash size={20} aria-hidden /> : <Eye size={20} aria-hidden />}
            </button>
          </div>
        </div>
        <FormError text={error} />
        <button className="muncul btn btn-main min-h-12 text-base font-semibold [--urut:5]" disabled={busy}>{busy ? 'Memeriksa password...' : 'Masuk'}</button>
      </form>
    </main>
  )
}
