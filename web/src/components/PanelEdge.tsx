import { useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'

const KEY = 'lebar-panel'
const DEFAULT = 390
const MIN = 340
/** Sisakan tempat untuk menu dan daftar. Batas yang sama dijaga CSS saat jendela dikecilkan. */
const max = () => Math.max(MIN, Math.min(900, innerWidth >= 1280 ? innerWidth - 680 : Math.round(innerWidth * 0.92)))
const clamp = (n: number) => Math.round(Math.min(max(), Math.max(MIN, n)))
const show = (n: number) => document.documentElement.style.setProperty('--panel', n + 'px')

function stored() {
  try { return Number(localStorage.getItem(KEY)) || DEFAULT } catch { return DEFAULT }
}
show(stored())

/** Tepi kiri panel detail: geser untuk melebarkan, klik dua kali untuk kembali ke lebar semula. */
export function PanelEdge() {
  const [width, setWidth] = useState(() => clamp(stored()))
  const [dragging, setDragging] = useState(false)
  const right = useRef(0)
  const set = (n: number, keep = true) => {
    const w = clamp(n)
    setWidth(w)
    show(w)
    if (keep) try { localStorage.setItem(KEY, String(w)) } catch { /* Penyimpanan diblokir: lebar berlaku sampai tab ditutup. */ }
  }
  const start = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button) return
    e.preventDefault()
    e.currentTarget.setPointerCapture(e.pointerId)
    right.current = e.currentTarget.parentElement!.getBoundingClientRect().right
    setDragging(true)
  }
  const stop = () => { if (dragging) { setDragging(false); set(width) } }
  const key = (e: KeyboardEvent) => {
    const to = { ArrowLeft: width + 24, ArrowRight: width - 24, Home: MIN, End: max(), Enter: DEFAULT }[e.key]
    if (to === undefined) return
    e.preventDefault()
    set(to)
  }
  return (
    <div role="separator" aria-orientation="vertical" aria-label="Lebar panel detail" aria-valuenow={width} aria-valuemin={MIN} aria-valuemax={max()} tabIndex={0}
      title="Geser untuk mengubah lebar. Klik dua kali untuk lebar semula."
      className="group absolute inset-y-0 -left-1.5 z-20 hidden w-3 cursor-col-resize touch-none place-items-center outline-none sm:grid"
      onPointerDown={start} onPointerMove={(e) => { if (dragging) set(right.current - e.clientX, false) }} onPointerUp={stop} onPointerCancel={stop}
      onDoubleClick={() => set(DEFAULT)} onKeyDown={key}>
      <span aria-hidden className={'absolute inset-y-0 left-1 w-[3px] group-hover:bg-brand group-focus-visible:bg-brand ' + (dragging ? 'bg-brand' : '')} />
      <span aria-hidden className={'relative h-10 w-1.5 rounded-full group-hover:bg-brand group-focus-visible:bg-brand ' + (dragging ? 'bg-brand' : 'bg-edge')} />
    </div>
  )
}
