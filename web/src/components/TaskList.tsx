import { CalendarBlank, CaretRight, Flag, Hourglass, ListChecks, PlayCircle, Plus, Repeat, Timer, type Icon } from '@phosphor-icons/react'
import { useState, type ReactNode } from 'react'
import type { Project, Task } from '../../../shared/types.ts'
import { api, dueText, duration, isLate, Link, useApp, shortDate } from '../lib.tsx'

/** Satu map: tab judul di atas, isinya di lembar di bawahnya. */
export function Folder({ title, count, icon: I, alert, href, aside, heading: H = 'h2', children }: {
  title: string; count?: number; icon?: Icon; alert?: boolean; href?: string; aside?: ReactNode; heading?: 'h2' | 'h3'; children: ReactNode
}) {
  const label = <>{I && <I size={18} aria-hidden />}{title}{count !== undefined && <span className="font-normal tabular-nums">{count}</span>}</>
  return (
    <section className="mt-6">
      <div className={'tab' + (alert ? ' tab-alert' : '')}>
        <H>{href ? <Link href={href} className="flex min-h-9 items-center gap-2 hover:text-brand">{label}</Link> : <span className="flex items-center gap-2">{label}</span>}</H>
      </div>
      <div className="sheet">{children}{aside}</div>
    </section>
  )
}

export function Progress({ p }: { p: Project }) {
  return (
    <span className="flex items-center gap-3">
      <span aria-hidden className="h-2.5 grow overflow-hidden rounded-full border border-edge bg-surface">
        <span className="block h-full bg-brand transition-[width]" style={{ width: `${p.total ? (p.done / p.total) * 100 : 0}%` }} />
      </span>
      <span className="min-w-32 text-sm whitespace-nowrap text-soft tabular-nums">{p.total ? `${p.done} dari ${p.total} selesai` : 'Belum ada task'}</span>
    </span>
  )
}

/** `doing`: tandai yang sedang dikerjakan, untuk daftar yang mencampur beberapa status. */
export function Meta({ task: t, doing }: { task: Task; doing?: boolean }) {
  const bits: [string, Icon | null, ReactNode][] = []
  if (doing && t.status === 'doing') bits.push(['d', PlayCircle, <b className="font-semibold text-brand">Doing</b>])
  if (t.priority === 1) bits.push(['p', Flag, <b className="font-semibold text-ink">Prioritas tinggi</b>])
  if (t.priority === 3) bits.push(['p', Flag, 'Prioritas rendah'])
  if (t.sub_total) bits.push(['s', ListChecks, `${t.sub_done}/${t.sub_total} langkah`])
  if (t.repeat_rule) bits.push(['r', Repeat, 'Berulang'])
  if (t.status === 'waiting') bits.push(['w', Hourglass, `Menunggu ${t.waiting_for}`.trim()])
  if (!bits.length && !t.labels.length) return null
  return (
    <span className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-sm text-soft">
      {bits.map(([k, I, text]) => <span key={k} className="inline-flex items-center gap-1">{I && <I size={15} aria-hidden weight={k === 'p' && t.priority === 1 ? 'fill' : 'regular'} />}{text}</span>)}
      {t.labels.map((l) => <span key={l} className="rounded bg-sunk px-1.5 text-brand">{l}</span>)}
    </span>
  )
}

export function Due({ task: t }: { task: Task }) {
  const { boot } = useApp()
  if (!t.due_date || t.status === 'done') return null
  const late = isLate(t, boot.today)
  return (
    <span className={'inline-flex items-center gap-1 text-sm whitespace-nowrap ' + (late ? 'font-semibold text-brick' : 'text-soft')}>
      <CalendarBlank size={15} aria-hidden weight={late ? 'fill' : 'regular'} />{dueText(t.due_date, boot.today)}
    </span>
  )
}

/** Tanggal selesai, dengan tanda kalau lewat deadline. */
function Finished({ task: t }: { task: Task }) {
  if (!t.completed_date) return null
  return (
    <span className="grid justify-items-end text-sm whitespace-nowrap text-soft">
      {shortDate(t.completed_date)}
      {t.due_date && t.completed_date > t.due_date && <span className="font-semibold text-brick">lewat deadline</span>}
    </span>
  )
}

const place = (t: Task) => [t.project_name ?? 'Tanpa proyek', t.client_name ?? t.workspace_name].filter(Boolean).join(', ')

function Brief({ task: t, doing }: { task: Task; doing?: boolean }) {
  return (
    <span className="flex flex-wrap items-center gap-x-3 text-sm text-soft">
      <span>{place(t)}</span>
      {t.priority === 1 && t.status !== 'done' && <span className="inline-flex items-center gap-1 font-semibold text-ink"><Flag size={14} weight="fill" aria-hidden /><span className="sr-only">Prioritas </span>Tinggi</span>}
      {doing && t.status === 'doing' && <span className="inline-flex items-center gap-1 font-semibold text-brand"><PlayCircle size={15} aria-hidden />Doing</span>}
      {t.status === 'waiting' && <span className="inline-flex items-center gap-1"><Hourglass size={14} aria-hidden />{`Menunggu ${t.waiting_for}`.trim()}</span>}
      {t.worked_ms > 0 && <span className="inline-flex items-center gap-1" title="Lama di Doing"><Timer size={14} aria-hidden /><span className="sr-only">Dikerjakan </span>{duration(t.worked_ms)}</span>}
    </span>
  )
}

interface RowLook {
  showProject?: boolean
  /** Hanya untuk dibaca: tanpa centang, yang selesai tidak dicoret. */
  report?: boolean
  /** Tampilkan tanggal selesainya. */
  dated?: boolean
  /** Tandai yang sedang dikerjakan. */
  doing?: boolean
  /** Dua baris saja: judul, lalu proyek dan tanda yang penting. Rinciannya di panel. */
  brief?: boolean
}

export function TaskRow({ task: t, actions, showProject = true, report, dated = report, doing, brief }: { task: Task; actions?: ReactNode } & RowLook) {
  const { run, open, openId, notify } = useApp()
  const done = t.status === 'done'
  async function toggle() {
    const set = (b: object) => run(() => api('PATCH', `/tasks/${t.id}`, b))
    if (done) return set({ status: 'todo' })
    if (!await set({ status: 'done' })) return
    notify(`"${t.title}" selesai`, () => set({ status: t.status, waiting_for: t.waiting_for, check_date: t.check_date }))
  }
  return (
    <li className={'flex flex-wrap items-start border-t border-line pr-4 first:border-t-0 hover:bg-sunk ' + (openId === t.id ? 'bg-sunk' : '')}>
      {/* Rekap hanya untuk dibaca. Status diubah dari panel detail, supaya tidak salah klik. */}
      {!report && <label className="grid size-11 shrink-0 place-items-center">
        <span className="sr-only">Selesai: {t.title}</span>
        <input type="checkbox" className="check" checked={done} onChange={toggle} />
      </label>}
      <button type="button" className={'grid min-h-11 min-w-0 flex-1 content-center gap-0.5 py-2 text-left active:text-brand ' + (report ? 'pl-5' : '')} onClick={() => open(t.id)}>
        <span className={'wrap-anywhere ' + (done && !report ? 'text-soft line-through' : 'font-medium')}>{t.title}</span>
        {!brief && <Meta task={t} doing={doing} />}
        {brief ? <Brief task={t} doing={doing} /> : showProject && <span className="text-sm text-soft">{place(t)}</span>}
      </button>
      <span className="flex min-h-11 items-center pl-3">{dated && done ? <Finished task={t} /> : <Due task={t} />}</span>
      {actions && <span className={'flex w-full gap-2 pb-2.5 ' + (report ? 'pl-5' : 'pl-11')}>{actions}</span>}
    </li>
  )
}

export const Rows = ({ tasks, actions, ...look }: { tasks: Task[]; actions?: (t: Task) => ReactNode } & RowLook) =>
  <ul>{tasks.map((t) => <TaskRow key={t.id} task={t} actions={actions?.(t)} {...look} />)}</ul>

/** Baris terakhir sebuah daftar: tambah langsung ke daftar itu. */
export const AddRow = ({ onClick, children }: { onClick: () => void; children: ReactNode }) =>
  <button type="button" className="flex min-h-11 w-full items-center gap-2.5 border-t border-line px-3.5 text-left font-medium text-soft hover:bg-sunk hover:text-ink active:bg-line" onClick={onClick}><Plus size={17} aria-hidden /> {children}</button>

export const Empty = ({ children }: { children: ReactNode }) => <div className="grid justify-items-start gap-3 px-5 py-5 text-soft">{children}</div>

/** Menampilkan beberapa baris dulu, sisanya dibuka di tempat. */
export function Peek<T>({ items, size = 3, children }: { items: T[]; size?: number; children: (shown: T[]) => ReactNode }) {
  const [all, setAll] = useState(false)
  return <>
    {children(all ? items : items.slice(0, size))}
    {items.length > size && (
      <button type="button" aria-expanded={all} className="flex min-h-11 w-full items-center gap-1.5 border-t border-line px-5 text-left font-semibold text-brand hover:bg-sunk active:bg-line" onClick={() => setAll(!all)}>
        {all ? `Tampilkan ${size} saja` : `Lihat semua ${items.length}`}<CaretRight size={14} weight="bold" aria-hidden className={all ? '-rotate-90' : 'rotate-90'} />
      </button>
    )}
  </>
}
