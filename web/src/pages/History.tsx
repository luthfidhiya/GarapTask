import { CheckCircle, MagnifyingGlass, X } from '@phosphor-icons/react'
import { useEffect, useState } from 'react'
import type { History as Data } from '../../../shared/types.ts'
import { DateRange, filterField, Select, type RangePreset } from '../components/Inputs.tsx'
import { Empty, Folder, Rows } from '../components/TaskList.tsx'
import { addDays } from '../../../shared/dates.ts'
import { Load, monthName, useApp, useData, useLocation } from '../lib.tsx'

const PAGE = 100
const NONE = { client: '', project: '', q: '', range: 'bulan', from: '', to: '' }

/** Awal bulan, `back` bulan sebelum bulan dari tanggal `day`. */
const monthStart = (day: string, back = 0) => {
  const d = new Date(Date.UTC(+day.slice(0, 4), +day.slice(5, 7) - 1 - back, 1))
  return d.toISOString().slice(0, 10)
}
const SAID: Record<string, string> = { bulan: 'bulan ini', 'bulan-lalu': 'bulan lalu', '3-bulan': 'dalam 3 bulan terakhir', tahun: 'tahun ini', semua: 'sejak awal', pilih: 'di rentang ini' }

/** Pilihan cepat rentang, dihitung dari hari ini. Yang pertama adalah bawaan. */
const presets = (today: string): RangePreset[] => [
  { key: 'bulan', label: 'Bulan ini', from: monthStart(today), to: today },
  { key: 'bulan-lalu', label: 'Bulan lalu', from: monthStart(today, 1), to: addDays(monthStart(today), -1) },
  { key: '3-bulan', label: '3 bulan terakhir', from: monthStart(today, 2), to: today },
  { key: 'tahun', label: 'Tahun ini', from: today.slice(0, 4) + '-01-01', to: today },
  { key: 'semua', label: 'Semua waktu', from: '', to: '' },
]

/** Rentang tanggal selesai yang dipakai. Pilihan cepat dihitung ulang supaya tetap benar setelah hari berganti. */
function span(f: typeof NONE, today: string): [string, string] {
  const p = presets(today).find((x) => x.key === f.range)
  return p ? [p.from, p.to] : [f.from, f.to]
}

// Bertahan selama tab terbuka, sama seperti filter di menu Task.
let saved = { scope: null as number | null, ...NONE }

/** Semua task yang pernah selesai, terbaru di atas, dikelompokkan per bulan. */
export function History() {
  const { boot, scope, inScope } = useApp()
  // ?rentang=semua dari tautan Lebih lama di menu Task, karena yang 14 hari terakhir sudah tampil di sana.
  const asked = useLocation().searchParams.get('rentang')
  const [f, setF] = useState(() => {
    if (saved.scope !== scope) saved = { scope, ...NONE }
    if (asked && presets(boot.today).some((p) => p.key === asked)) saved = { ...saved, range: asked }
    return saved
  })
  const [q, setQ] = useState(f.q)
  const [limit, setLimit] = useState(PAGE)
  const filter = (x: Partial<typeof NONE>) => { setF((old) => (saved = { ...old, ...x })); setLimit(PAGE) }
  // Tunggu ketikan berhenti sebentar sebelum mencari.
  useEffect(() => {
    if (q.trim() === f.q) return
    const t = setTimeout(() => filter({ q: q.trim() }), 250)
    return () => clearTimeout(t)
  }, [q, f.q])
  const params = new URLSearchParams({ limit: String(limit) })
  for (const k of ['client', 'project', 'q'] as const) if (f[k]) params.set(k, f[k])
  const [from, to] = span(f, boot.today)
  if (from) params.set('from', from)
  if (to) params.set('to', to)
  const data = useData<Data>(inScope('/history?' + params), true)
  const clients = boot.clients.filter((c) => scope === null || c.workspace_id === scope)
  // Proyek yang diarsipkan tetap bisa dicari riwayatnya.
  const projects = boot.projects.filter((p) => (scope === null || p.workspace_id === scope) && (!f.client || String(p.client_id) === f.client))
  const filtered = !!(f.client || f.project || q || f.range !== 'bulan')
  const clear = () => { setQ(''); filter(NONE) }
  return (
    <section className="max-w-4xl">
      <h2 className="sr-only">Riwayat selesai</h2>
      <div role="group" aria-label="Filter" className="mt-5 flex flex-wrap items-center gap-2">
        <label className="flex w-full items-center gap-2 rounded-lg border border-edge bg-surface pl-3 text-soft focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-brand sm:w-auto sm:min-w-52 sm:grow">
          <MagnifyingGlass size={17} aria-hidden /><span className="sr-only">Cari task selesai</span>
          <input id="r-q" type="search" className="min-h-11 w-full min-w-0 bg-transparent pr-2 text-base text-ink outline-none md:min-h-9 md:text-[15px]" placeholder="Judul, proyek, atau label" maxLength={200} value={q} onChange={(e) => setQ(e.target.value)} />
        </label>
        <div className="grid min-w-0 grow grid-cols-2 gap-2 sm:flex sm:grow-0">
          <div className="col-span-2 sm:col-span-1"><DateRange id="r-range" label="Rentang tanggal selesai" from={from} to={to} presets={presets(boot.today)} onChange={(r) => filter({ range: r.key, from: r.from, to: r.to })} /></div>
          <Select id="r-client" label="Client" className={filterField(f.client, 'sm:w-40!')} value={f.client} onChange={(client) => filter({ client, project: '' })} options={[{ value: '', label: 'Semua client', short: 'Client' }, ...clients.map((c) => ({ value: String(c.id), label: c.name }))]} />
          <Select id="r-project" label="Proyek" className={filterField(f.project, 'sm:w-44!')} value={f.project} onChange={(project) => filter({ project })} options={[{ value: '', label: 'Semua proyek', short: 'Proyek' }, ...projects.map((p) => ({ value: String(p.id), label: p.archived ? `${p.name} (arsip)` : p.name }))]} />
        </div>
        <button type="button" className={'btn btn-plain size-11 p-0 md:size-9 ' + (filtered ? '' : 'invisible')} title="Hapus filter" aria-label="Hapus filter" onClick={clear}><X size={17} aria-hidden /></button>
      </div>
      <Load from={data} what="riwayat">{(h) => {
        if (!h.total) return (
          <Folder title={filtered ? 'Tidak ada yang cocok' : 'Bulan ini masih kosong'} icon={CheckCircle}>
            <Empty>{filtered
              ? <><p>Tidak ada task selesai yang cocok dengan pencarian dan filter ini.</p><button type="button" className="btn" onClick={clear}>Hapus filter</button></>
              : <><p>Belum ada task yang selesai bulan ini.</p><button type="button" className="btn" onClick={() => filter({ range: 'semua' })}>Lihat semua waktu</button></>}</Empty>
          </Folder>
        )
        return <>
          <p role="status" className="mt-4 text-soft tabular-nums">{h.total} task selesai {SAID[f.range] ?? ''}</p>
          <div className="-mt-3">{h.months.map((m) => {
            const own = h.tasks.filter((t) => t.completed_date!.startsWith(m.month))
            return own.length > 0 && <Folder key={m.month} title={monthName(m.month + '-01')} count={m.count}><Rows report tasks={own} /></Folder>
          })}</div>
          {h.tasks.length < h.total && (
            <div className="mt-5 flex flex-wrap items-center gap-3">
              <button type="button" className="btn" onClick={() => setLimit(limit + PAGE)}>Tampilkan lebih lama</button>
              <span className="text-soft tabular-nums">{h.tasks.length} dari {h.total} tampil</span>
            </div>
          )}
        </>
      }}</Load>
    </section>
  )
}
