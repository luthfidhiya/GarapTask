import { MagnifyingGlass } from '@phosphor-icons/react'
import { useEffect, useRef, useState, type RefObject } from 'react'
import { goBack, navigate, searchFor } from '../lib.tsx'

/** Kotak cari di atas semua halaman. Hasilnya tampil sambil mengetik, dan mengosongkannya kembali ke halaman asal. */
export function SearchBox({ q, path, ref }: { q: string; path: string; ref: RefObject<HTMLInputElement | null> }) {
  const active = path === '/cari'
  const [text, setText] = useState(q)
  const sent = useRef(q)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  // Alamat berubah bukan dari ketikan di sini: ikuti alamatnya, dan batalkan pencarian yang belum jalan.
  useEffect(() => {
    if (active && q === sent.current) return
    clearTimeout(timer.current)
    sent.current = q
    setText(q)
  }, [q, path])
  useEffect(() => () => clearTimeout(timer.current), [])

  function search(v: string) {
    clearTimeout(timer.current)
    const x = v.trim()
    if (x === sent.current) return
    if (x) { sent.current = x; searchFor(x) } else if (active) goBack(() => navigate('/'))
  }
  function type(v: string) {
    setText(v)
    clearTimeout(timer.current)
    const n = v.trim().length
    // Satu huruf belum cukup untuk meninggalkan halaman yang sedang dibuka.
    if (n > 1 || active) timer.current = setTimeout(() => search(v), n ? 250 : 500)
  }
  return (
    <form role="search" className="flex min-w-0 grow items-center gap-2 rounded-lg border border-edge bg-surface pl-3 focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-brand md:max-w-md" onSubmit={(e) => {
      e.preventDefault()
      search(text)
      // Di HP, Enter menutup papan ketik supaya hasilnya kelihatan.
      if (matchMedia('(pointer: coarse)').matches) ref.current?.blur()
    }}>
      <label htmlFor="cari" className="flex items-center gap-1.5 text-soft"><MagnifyingGlass size={18} aria-hidden /> Cari</label>
      <input id="cari" ref={ref} type="search" autoComplete="off" maxLength={200} value={text} title="Tekan / untuk mencari"
        className="min-h-11 w-full min-w-0 bg-transparent pr-2 text-base outline-none md:min-h-9 md:text-[15px]"
        onChange={(e) => type(e.target.value)}
        onKeyDown={(e) => {
          if (e.key !== 'Escape' || !text) return
          e.preventDefault()
          setText('')
          search('')
        }} />
    </form>
  )
}
