import { CaretRight } from '@phosphor-icons/react'
import { useState } from 'react'
import { addDays } from '../../../shared/dates.ts'
import type { Recap } from '../../../shared/types.ts'
import { shortDate } from '../lib.tsx'

type Week = Recap['weeks'][number]
const range = (w: Week) => `${shortDate(w.start)} sampai ${shortDate(addDays(w.start, 6))}`
const Key = ({ className, children }: { className: string; children: string }) =>
  <span className="inline-flex items-center gap-1.5"><span aria-hidden className={'size-3 rounded-sm ' + className} />{children}</span>

/** Dua batang per minggu. Angkanya dibaca di baris atas saat disorot atau difokus. Klik memilih minggunya. */
export function WeeksChart({ weeks, selected, onSelect, title = 'Task masuk dan selesai per minggu' }: { weeks: Week[]; selected: string; onSelect: (start: string) => void; title?: string }) {
  const [picked, setPicked] = useState<number | null>(null)
  const chosen = weeks.findIndex((w) => w.start === selected)
  const top = Math.max(2, Math.ceil(Math.max(...weeks.flatMap((w) => [w.created, w.done])) / 2) * 2)
  const at = picked ?? chosen
  const now = weeks[at]!
  return (
    <section>
      {title && <h2 className="font-semibold">{title}</h2>}
      <div className="mt-1 flex flex-wrap justify-between gap-x-6 gap-y-1 text-sm text-soft">
        <p aria-live="polite">{range(now)}: <b className="text-ink">{now.created} masuk, {now.done} selesai</b></p>
        <p className="flex gap-4"><Key className="bg-edge">Masuk</Key><Key className="bg-brand">Selesai</Key></p>
      </div>
      <div className="mt-4 grid grid-cols-[1.5rem_minmax(0,1fr)] gap-x-2" onMouseLeave={() => setPicked(null)}>
        <div aria-hidden className="relative h-44 text-right text-sm text-soft tabular-nums">
          {[top, top / 2, 0].map((v) => <span key={v} className="absolute right-0 -translate-y-1/2" style={{ top: `${100 - (v / top) * 100}%` }}>{v}</span>)}
        </div>
        <div className="relative">
          <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-44">
            {[0, 50, 100].map((y) => <span key={y} className={'absolute inset-x-0 border-t ' + (y === 100 ? 'border-edge' : 'border-line')} style={{ top: `${y}%` }} />)}
          </div>
          <div className="relative grid grid-cols-8">
            {weeks.map((w, i) => (
              <button key={w.start} type="button" aria-pressed={i === chosen} aria-label={`${range(w)}: ${w.created} masuk, ${w.done} selesai`}
                className={'flex flex-col rounded-md pb-1 ' + (i === chosen ? 'bg-brand/12' : picked === i ? 'bg-line/60' : '')}
                onMouseEnter={() => setPicked(i)} onFocus={() => setPicked(i)} onBlur={() => setPicked(null)} onClick={() => onSelect(w.start)}>
                <span className="flex h-44 w-full items-end justify-center gap-0.5 px-1">
                  <span className="tumbuh w-full max-w-5 rounded-t bg-edge" style={{ height: `${(w.created / top) * 100}%` }} />
                  <span className="tumbuh w-full max-w-5 rounded-t bg-brand" style={{ height: `${(w.done / top) * 100}%` }} />
                </span>
                <span className={'mt-1.5 block w-full text-center text-[13px] leading-tight ' + (i === chosen ? 'font-semibold text-ink' : 'text-soft')}>{shortDate(w.start).split(' ').map((s) => <span key={s} className="block sm:inline">{s} </span>)}</span>
              </button>
            ))}
          </div>
        </div>
      </div>
      <details className="mt-2">
        <summary className="btn btn-plain -ml-3 text-sm">Lihat sebagai tabel</summary>
        <table className="mt-1 w-full max-w-md text-left tabular-nums">
          <thead><tr className="text-sm text-soft"><th className="py-1 font-medium">Minggu</th><th className="text-right font-medium">Masuk</th><th className="text-right font-medium">Selesai</th></tr></thead>
          <tbody>{weeks.map((w) => <tr key={w.start} className="border-t border-line"><td className="py-1">{range(w)}</td><td className="text-right">{w.created}</td><td className="text-right">{w.done}</td></tr>)}</tbody>
        </table>
      </details>
    </section>
  )
}

type Pair = { id: number | null; name: string; count: number; created: number }

/** Dua batang mendatar per baris: masuk (abu) dan selesai (biru), terbanyak selesai di atas. Dengan `limit`, sisanya disimpan di balik satu tombol. */
export function Bars({ title, rows, limit = Infinity }: { title: string; rows: Pair[]; limit?: number }) {
  const [all, setAll] = useState(false)
  // created bisa kosong kalau server belum diperbarui; dianggap nol supaya batang tetap tergambar.
  rows = rows.map((r) => ({ ...r, created: r.created ?? 0 }))
  const max = Math.max(1, ...rows.flatMap((r) => [r.count, r.created]))
  const cut = rows.length > limit + 1 && !all
  const bar = (n: number, color: string) => (
    <span className="flex items-center gap-2">
      <span aria-hidden className={'tumbuh-x h-2.5 rounded-r ' + color} style={{ width: n ? `calc((100% - 2.5rem) * ${n / max})` : '2px' }} />
      <span className="text-sm leading-none tabular-nums">{n}</span>
    </span>
  )
  return (
    <section className="min-w-0">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 className="font-semibold">{title}</h2>
        <p className="flex gap-4 text-sm text-soft"><Key className="bg-edge">Masuk</Key><Key className="bg-brand">Selesai</Key></p>
      </div>
      <ul className="mt-3 grid gap-3">
        {(cut ? rows.slice(0, limit) : rows).map((r) => (
          <li key={r.id ?? 0} className="grid grid-cols-[minmax(0,140px)_minmax(0,1fr)] items-center gap-3">
            <span className="wrap-anywhere">{r.name}</span>
            <span className="grid gap-1" aria-label={`${r.created} masuk, ${r.count} selesai`} role="img">{bar(r.created, 'bg-edge')}{bar(r.count, 'bg-brand')}</span>
          </li>
        ))}
      </ul>
      {rows.length > limit + 1 && (
        <button type="button" aria-expanded={all} className="mt-2 inline-flex min-h-11 items-center gap-1.5 font-semibold text-brand hover:text-brand-deep md:min-h-9" onClick={() => setAll(!all)}>
          {all ? `Tampilkan ${limit} saja` : `${rows.length - limit} lainnya`}<CaretRight size={13} weight="bold" aria-hidden className={all ? '-rotate-90' : 'rotate-90'} />
        </button>
      )}
    </section>
  )
}
