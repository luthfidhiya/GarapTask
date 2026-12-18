import { useEffect, useRef, type CSSProperties } from 'react'
import { Link } from '../lib.tsx'

/**
 * Bagian-bagian dalam satu halaman. Pilihannya ada di alamat, jadi tombol kembali dan tautan langsung tetap jalan.
 * Sampai tiga tab dibagi rata. Lebih dari itu jadi satu baris yang bisa digeser di layar sempit.
 */
export function Tabs({ label, path, current, items }: { label: string; path: string; current: string; items: readonly (readonly [key: string, label: string, count?: number, alert?: boolean])[] }) {
  const many = items.length > 3
  const bar = useRef<HTMLElement>(null)
  // Tab yang terpilih selalu kelihatan walau barisnya digeser.
  useEffect(() => { if (many) bar.current?.querySelector('[aria-current=page]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' }) }, [current, many])
  return (
    <nav ref={bar} aria-label={label}
      className={'mt-5 gap-1 rounded-xl bg-line p-1 ' + (many ? 'flex max-w-full overflow-x-auto [scrollbar-width:none] sm:inline-flex' : 'grid grid-cols-[repeat(var(--n),minmax(0,1fr))] sm:inline-grid')}
      style={{ '--n': items.length } as CSSProperties}>
      {items.map(([key, name, n, alert]) => (
        <Link key={key} href={`${path}?isi=${key}`} aria-current={current === key ? 'page' : undefined}
          className="flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-lg px-3 text-center font-medium whitespace-nowrap text-soft hover:text-ink active:bg-sunk aria-[current]:bg-surface aria-[current]:font-semibold aria-[current]:text-ink md:min-h-9 md:px-4">
          {name}{n !== undefined && <span className={'min-w-6 rounded-full px-1.5 py-px text-center text-[13px] font-semibold tabular-nums ' + (alert && n > 0 ? 'bg-brick text-on-brick' : 'bg-ground text-soft')}>{n}</span>}
        </Link>
      ))}
    </nav>
  )
}
