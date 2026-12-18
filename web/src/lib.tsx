import { createContext, useContext, useEffect, useState, type AnchorHTMLAttributes, type ReactNode } from 'react'
import { diffDays } from '../../shared/dates.ts'
import type { Bootstrap, Status, Task } from '../../shared/types.ts'

export class ApiError extends Error {
  constructor(public status: number, message: string) { super(message) }
}

export async function api<T = unknown>(method: string, path: string, body?: unknown): Promise<T> {
  let r: Response
  const text = body === undefined ? undefined : JSON.stringify(body)
  try {
    r = await fetch('/api' + path, {
      method,
      headers: body === undefined ? {} : { 'content-type': 'application/json' },
      body: text,
      // Simpanan terakhir tetap terkirim walau tab ditutup. Browser membatasi ukurannya 64 KB.
      keepalive: !!text && text.length < 15_000,
    })
  } catch {
    throw new ApiError(0, 'Server tidak terhubung. Cek koneksi, lalu coba lagi.')
  }
  const data = await r.json().catch(() => null)
  if (!r.ok) throw new ApiError(r.status, data?.error ?? `Server membalas ${r.status}`)
  return data as T
}

/** Isian awal pop-up tambah task. */
export interface Draft { project_id?: number | null; status?: Status; due_date?: string }

/** Kabar setelah sebuah aksi, dengan satu tombol kalau ada lanjutannya. Tombolnya bernama Urungkan kecuali diberi label lain. */
export interface Notice { text: string; action?: () => void; label?: string }

export interface AppState {
  boot: Bootstrap
  version: number
  /** Workspace yang sedang dilihat. null berarti semua. */
  scope: number | null
  setScope: (id: number | null) => void
  /** Menambahkan workspace yang dipilih ke alamat API. */
  inScope: (path: string) => string
  openId: number | null
  open: (id: number | null) => void
  compose: (d?: Draft) => void
  reload: () => void
  /** Jalankan perubahan, muat ulang data, dan tampilkan error di atas halaman kalau gagal. */
  run: <T>(fn: () => Promise<T>) => Promise<T | undefined>
  report: (e: unknown) => void
  notify: (text: string, action?: () => void, label?: string) => void
}
export const AppContext = createContext<AppState | null>(null)
export const useApp = () => useContext(AppContext)!

/** Simpan dari dalam pop-up: errornya tampil di pop-up itu, bukan di belakangnya. */
export function useSubmit() {
  const { reload, report } = useApp()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function submit<T>(fn: () => Promise<T>): Promise<T | undefined> {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      const r = await fn()
      reload()
      return r
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) report(e)
      else setError(e instanceof Error ? e.message : 'Gagal menyimpan')
    } finally { setBusy(false) }
  }
  return { busy, error, submit }
}

export interface Loaded<T> { data: T | null; error: string }

/** Mengambil data dan memuat ulang setiap ada perubahan. Data lama tetap tampil selama path sama.
 *  Dengan keep, data lama juga bertahan saat path berganti, supaya halaman tidak kosong sekejap. */
export function useData<T>(path: string, keep = false): Loaded<T> {
  const { version, report } = useApp()
  const [state, set] = useState<Loaded<T> & { path: string }>({ path, data: null, error: '' })
  useEffect(() => {
    let live = true
    api<T>('GET', path).then(
      (data) => live && set({ path, data, error: '' }),
      (e) => {
        if (!live) return
        if (e instanceof ApiError && e.status === 401) report(e)
        else set((s) => ({ path, data: keep || s.path === path ? s.data : null, error: (e as Error).message }))
      },
    )
    return () => { live = false }
  }, [path, version])
  return keep || state.path === path ? state : { data: null, error: '' }
}

/** Keadaan memuat dan gagal untuk semua halaman. */
export function Load<T>({ from, what, children }: { from: Loaded<T>; what: string; children: (data: T) => ReactNode }) {
  const { reload } = useApp()
  return (
    <>
      {from.error && (
        <div role="alert" className="mt-5 flex flex-wrap items-center gap-3 rounded-xl border border-brick bg-brick-wash px-4 py-3">
          <p className="grow">Gagal memuat {what}. {from.error}</p>
          <button type="button" className="btn" onClick={reload}>Coba lagi</button>
        </div>
      )}
      {from.data !== null ? children(from.data) : !from.error && <p role="status" className="mt-6 text-soft">Memuat {what}...</p>}
    </>
  )
}

/** Catatan tiap langkah riwayat browser: urutan, halaman asalnya, posisi gulir, dan apakah ini panel detail. */
interface Entry { i: number; from?: string; y?: number; panel?: boolean }
const entry = (): Entry => (history.state as Entry | null) ?? { i: 0 }
let pageName = ''
let pagePath = location.pathname
export const setPageName = (name: string) => { pageName = name }
const moved = () => dispatchEvent(new Event('pindah'))

// Data dimuat setelah halaman tampil, jadi posisi gulir dikembalikan sendiri begitu isinya cukup panjang.
history.scrollRestoration = 'manual'
addEventListener('popstate', () => {
  if (location.pathname === pagePath) return
  pagePath = location.pathname
  const y = entry().y ?? 0
  const until = performance.now() + 1500
  const restore = () => {
    if (pagePath !== location.pathname) return
    scrollTo(0, y)
    if (Math.abs(scrollY - y) > 1 && performance.now() < until) requestAnimationFrame(restore)
  }
  requestAnimationFrame(restore)
})

function push(to: string, next: Omit<Entry, 'i'>) {
  history.replaceState({ ...entry(), y: scrollY }, '')
  history.pushState({ ...next, i: entry().i + 1 }, '', to)
}
export function navigate(to: string) {
  if (to !== location.pathname + location.search) push(to, { from: pageName })
  pagePath = location.pathname
  moved()
  scrollTo(0, 0)
}

/** Membuka hasil pencarian. Selama di halaman hasil, riwayat tidak bertambah, jadi tombol kembali langsung ke halaman asal. */
export function searchFor(q: string) {
  const to = '/cari?q=' + encodeURIComponent(q)
  if (location.pathname !== '/cari') return navigate(to)
  const replace = () => { history.replaceState(entry(), '', to); moved(); scrollTo(0, 0) }
  // Panel detail punya langkah sendiri di riwayat. Tutup dulu, baru ganti pencariannya.
  if (entry().panel) { addEventListener('popstate', replace, { once: true }); history.back() } else replace()
}

/** Pindah dari halaman yang isinya baru dihapus, tanpa meninggalkannya di riwayat. */
export function leaveTo(to: string) {
  history.replaceState(entry(), '', to)
  pagePath = location.pathname
  moved()
  scrollTo(0, 0)
}

/** Panel detail masuk riwayat, supaya tombol kembali di HP menutup panel, bukan meninggalkan halaman. */
export function showTask(id: number | null) {
  const u = new URL(location.href)
  const shown = u.searchParams.has('task')
  if (id === null) {
    if (!shown) return
    if (entry().panel) { history.back(); return }
    u.searchParams.delete('task')
    history.replaceState(entry(), '', u.pathname + u.search)
  } else {
    u.searchParams.set('task', String(id))
    const to = u.pathname + u.search
    if (shown) history.replaceState(entry(), '', to)
    else push(to, { from: entry().from, panel: true })
  }
  moved()
}

const back = () => { const e = entry(); const steps = e.panel ? 2 : 1; return e.from && e.i >= steps ? { name: e.from, steps } : null }
/** Nama halaman yang dituju tombol kembali, atau null kalau halaman ini dibuka langsung dari alamatnya. */
export const previousPage = () => back()?.name ?? null
export const goBack = (otherwise: () => void) => { const b = back(); if (b) history.go(-b.steps); else otherwise() }

export function useLocation() {
  const [loc, set] = useState(location.pathname + location.search)
  useEffect(() => {
    const f = () => set(location.pathname + location.search)
    addEventListener('popstate', f)
    addEventListener('pindah', f)
    return () => { removeEventListener('popstate', f); removeEventListener('pindah', f) }
  }, [])
  return new URL(loc, location.origin)
}
export function Link({ href, onClick, ...rest }: AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) {
  return <a href={href} {...rest} onClick={(e) => {
    onClick?.(e)
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button) return
    e.preventDefault()
    navigate(href)
  }} />
}

const fmt = (o: Intl.DateTimeFormatOptions) => {
  const f = new Intl.DateTimeFormat('id-ID', { ...o, timeZone: 'UTC' })
  return (d: string) => f.format(new Date(d + 'T00:00:00Z'))
}
export const longDate = fmt({ weekday: 'long', day: 'numeric', month: 'long' })
export const fullDate = fmt({ weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
export const plainDate = fmt({ day: 'numeric', month: 'long', year: 'numeric' })
export const monthName = fmt({ month: 'long', year: 'numeric' })
const dayName = fmt({ weekday: 'long' })
export const shortDate = fmt({ day: 'numeric', month: 'short' })
export const shortYear = fmt({ day: 'numeric', month: 'short', year: 'numeric' })

/** Lama waktu dalam bahasa sehari-hari: "45 menit", "3 jam 20 menit", "2 hari 4 jam". */
export function duration(ms: number) {
  const min = Math.floor(ms / 60000)
  if (min < 1) return 'kurang dari 1 menit'
  if (min < 60) return `${min} menit`
  const h = Math.floor(min / 60), d = Math.floor(h / 24)
  if (d < 1) return `${h} jam` + (min % 60 ? ` ${min % 60} menit` : '')
  return `${d} hari` + (h % 24 ? ` ${h % 24} jam` : '')
}

const clock = new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
/** Tanggal dan jam dari waktu epoch, di zona waktu perangkat. */
export const moment = (at: number) => clock.format(new Date(at))

export function dueText(d: string, today: string) {
  const n = diffDays(d, today)
  if (n < 0) return `telat ${-n} hari`
  if (n === 0) return 'hari ini'
  if (n === 1) return 'besok'
  if (n < 7) return dayName(d)
  return d.slice(0, 4) === today.slice(0, 4) ? shortDate(d) : shortYear(d)
}
export const isLate = (t: Task, today: string) => t.status !== 'done' && !!t.due_date && t.due_date < today

/** Yang paling mendesak dulu: telat dan jatuh tempo hari ini, lalu yang sedang dikerjakan, lalu sisanya. */
export function byUrgency(tasks: Task[], today: string) {
  const due = (t: Task) => t.due_date ?? '9999'
  const isNow = (t: Task) => due(t) <= today
  const now = tasks.filter(isNow).sort((a, b) => due(a).localeCompare(due(b)) || a.priority - b.priority)
  const rest = tasks.filter((t) => !isNow(t))
  const doing = rest.filter((t) => t.status === 'doing')
  const waiting = rest.filter((t) => t.status === 'waiting')
  const next = rest.filter((t) => t.status === 'todo')
  return { now, doing, waiting, next }
}

export const STATUS = { todo: 'Todo', doing: 'Doing', waiting: 'Menunggu', done: 'Done' } as const
export const PRIORITY = { 1: 'Tinggi', 2: 'Sedang', 3: 'Rendah' } as const
export const REPEAT = { daily: 'Tiap hari', weekly: 'Tiap minggu', monthly: 'Tiap bulan' } as const

/** Baris catatan yang berisi alamat http(s), supaya bisa diklik. */
export function Linkified({ text }: { text: string }) {
  const lines = text.split('\n').filter((l) => /https?:\/\//.test(l))
  if (!lines.length) return null
  return (
    <ul className="mt-1 text-sm wrap-anywhere text-soft">
      {lines.map((l, n) => (
        <li key={n} className="py-1">{l.split(/(https?:\/\/[^\s<>"]+)/g).map((s, i) =>
          i % 2 ? <a key={i} href={s} target="_blank" rel="noreferrer" className="inline-block py-2.5 text-brand md:py-0">{s}</a> : s)}</li>
      ))}
    </ul>
  )
}
