import { DndContext, DragOverlay, MouseSensor, TouchSensor, useDraggable, useDroppable, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core'
import { CaretLeft, CaretRight, CheckCircle, Flag } from '@phosphor-icons/react'
import { useEffect, useState } from 'react'
import { addDays, weekStart } from '../../../shared/dates.ts'
import type { Task } from '../../../shared/types.ts'
import { api, fullDate, isLate, Load, monthName, useApp, useData } from '../lib.tsx'
import { AddRow, Empty, Folder, Rows } from './TaskList.tsx'

const DAYS = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min']
const SHOWN = 3

/** Bulan dan tanggal yang dipilih bertahan selama tab terbuka, sama seperti filter. */
let saved: { month: string; day: string } | null = null
const monthOf = (d: string) => d.slice(0, 8) + '01'
const shiftMonth = (m: string, n: number) => {
  const [y, mo] = m.split('-').map(Number) as [number, number]
  const i = y * 12 + (mo - 1) + n
  return `${Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, '0')}-01`
}

interface Props {
  /** Filter client, proyek, dan label yang sama dengan papan. */
  query: URLSearchParams
  /** Filter Telat dan Prioritas tinggi, diterapkan di sini. */
  keep: (t: Task) => boolean
  filtered: boolean
  projectId: number | null
  /** Task belum selesai yang tidak punya deadline, jadi tidak tampil di kalender. */
  undated: number
}

export function Calendar({ query, keep, filtered, projectId, undated }: Props) {
  const { boot, run, inScope, compose } = useApp()
  const [view, setView] = useState(() => saved ?? { month: monthOf(boot.today), day: boot.today })
  const go = (x: Partial<typeof view>) => setView((saved = { ...view, ...x }))
  const first = weekStart(view.month)
  const last = addDays(weekStart(addDays(shiftMonth(view.month, 1), -1)), 6)
  const days = Array.from({ length: Math.round((Date.parse(last) - Date.parse(first)) / 86_400_000) + 1 }, (_, i) => addDays(first, i))

  const params = new URLSearchParams(query)
  params.set('due_from', first)
  params.set('due_to', last)
  const server = useData<Task[]>(inScope('/tasks?' + params), true)
  const [tasks, setTasks] = useState<Task[]>([])
  useEffect(() => { if (server.data) setTasks(server.data) }, [server.data])
  const shown = tasks.filter(keep)
  const on = (d: string) => shown.filter((t) => t.due_date === d)

  const [dragId, setDragId] = useState<number | null>(null)
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 220, tolerance: 8 } }),
  )
  function onDragEnd({ active, over }: DragEndEvent) {
    setDragId(null)
    const t = tasks.find((x) => x.id === active.id)
    const to = over?.data.current?.date as string | undefined
    if (!t || !to || to === t.due_date) return
    // Tampilkan dulu di tanggal baru, server menyusul.
    setTasks((ts) => ts.map((x) => (x.id === t.id ? { ...x, due_date: to } : x)))
    go({ day: to })
    run(() => api('PATCH', `/tasks/${t.id}`, { due_date: to }))
  }
  const dragged = tasks.find((t) => t.id === dragId)
  const picked = on(view.day)

  return (
    <>
      <div className="mt-5 flex flex-wrap items-center gap-x-3 gap-y-2">
        <div className="flex items-center gap-1">
          <button type="button" className="btn btn-plain size-11 p-0 md:size-9" aria-label="Bulan sebelumnya" onClick={() => go({ month: shiftMonth(view.month, -1) })}><CaretLeft size={18} aria-hidden /></button>
          <h2 className="min-w-40 text-center text-lg font-bold capitalize" aria-live="polite">{monthName(view.month)}</h2>
          <button type="button" className="btn btn-plain size-11 p-0 md:size-9" aria-label="Bulan berikutnya" onClick={() => go({ month: shiftMonth(view.month, 1) })}><CaretRight size={18} aria-hidden /></button>
        </div>
        <button type="button" className="btn" disabled={view.month === monthOf(boot.today) && view.day === boot.today} onClick={() => go({ month: monthOf(boot.today), day: boot.today })}>Hari ini</button>
        {undated > 0 && <p className="text-sm text-soft sm:ml-auto">{undated} task belum punya deadline, lihat di Daftar.</p>}
      </div>
      <Load from={server} what="kalender">{() => (
        <DndContext sensors={sensors} onDragStart={(e) => setDragId(Number(e.active.id))} onDragCancel={() => setDragId(null)} onDragEnd={onDragEnd}>
          <div className="mt-3 overflow-hidden rounded-xl border border-line bg-line">
            <div aria-hidden className="grid grid-cols-[repeat(7,minmax(0,1fr))] gap-px border-b border-line">
              {DAYS.map((d, i) => <span key={d} className={'bg-sunk py-1.5 text-center text-sm font-semibold ' + (i > 4 ? 'text-soft' : '')}>{d}</span>)}
            </div>
            <div className="grid grid-cols-[repeat(7,minmax(0,1fr))] gap-px">
              {days.map((d) => <Day key={d} date={d} tasks={on(d)} inMonth={d.slice(0, 7) === view.month.slice(0, 7)} today={d === boot.today} selected={d === view.day} onSelect={() => go({ day: d })} />)}
            </div>
          </div>
          <DragOverlay dropAnimation={null}>{dragged && <div className="w-40"><ChipLook task={dragged} lifted /></div>}</DragOverlay>
        </DndContext>
      )}</Load>
      <Folder title={fullDate(view.day)} count={picked.length}>
        {picked.length ? <Rows tasks={picked} /> : <Empty><p>{filtered ? 'Tidak ada yang cocok dengan filter di tanggal ini.' : 'Tidak ada deadline di tanggal ini.'}</p></Empty>}
        <AddRow onClick={() => compose({ status: 'todo', project_id: projectId, due_date: view.day })}>Tambah dengan deadline ini</AddRow>
      </Folder>
    </>
  )
}

function Day({ date, tasks, inMonth, today, selected, onSelect }: { date: string; tasks: Task[]; inMonth: boolean; today: boolean; selected: boolean; onSelect: () => void }) {
  const { boot } = useApp()
  const { setNodeRef, isOver } = useDroppable({ id: 'hari:' + date, data: { date } })
  const n = Number(date.slice(8))
  const extra = tasks.length - SHOWN
  return (
    <div ref={setNodeRef} className={'relative flex min-h-16 min-w-0 flex-col gap-1 p-1 sm:min-h-28 sm:p-1.5 ' + (isOver ? 'bg-brand/15' : selected ? 'bg-sunk' : inMonth ? 'bg-surface' : 'bg-sunk/60')}>
      {/* Seluruh kotak bisa dipilih. Tombolnya di bawah kartu task supaya kartu tetap bisa diklik. */}
      <button type="button" className={'absolute inset-0 hover:bg-sunk/70 ' + (selected ? 'ring-2 ring-brand ring-inset' : '')} aria-pressed={selected}
        aria-label={`${fullDate(date)}, ${tasks.length ? `${tasks.length} task` : 'tidak ada task'}`} onClick={onSelect} />
      <span aria-hidden className={'pointer-events-none relative grid size-7 place-items-center self-center rounded-full text-sm tabular-nums sm:self-start '
        + (today ? 'bg-brand font-bold text-on-brand' : inMonth ? 'font-semibold' : 'text-soft')}>{n}</span>
      {/* Di HP kotaknya terlalu sempit untuk judul, jadi hanya titik. Isinya tampil di bawah kalender. */}
      {tasks.length > 0 && (
        <span aria-hidden className="pointer-events-none relative flex justify-center gap-0.5 sm:hidden">
          {tasks.slice(0, SHOWN).map((t) => <span key={t.id} className={'size-1.5 rounded-full ' + (t.status === 'done' ? 'bg-edge' : isLate(t, boot.today) ? 'bg-brick' : 'bg-brand')} />)}
          {extra > 0 && <span className="text-[11px] leading-none font-semibold text-soft">+</span>}
        </span>
      )}
      <ul className="relative hidden min-w-0 grid-cols-1 gap-1 sm:grid">
        {tasks.slice(0, SHOWN).map((t) => <Chip key={t.id} task={t} />)}
      </ul>
      {extra > 0 && <span aria-hidden className="pointer-events-none relative hidden px-1.5 text-xs font-semibold text-soft sm:block">+{extra} lagi</span>}
    </div>
  )
}

function ChipLook({ task: t, lifted }: { task: Task; lifted?: boolean }) {
  const { boot } = useApp()
  const late = isLate(t, boot.today)
  return (
    <span className={'flex min-h-7 items-center gap-1 rounded-md border px-1.5 text-left text-[13px] leading-tight '
      + (lifted ? 'border-brand bg-surface shadow-xl ' : 'border-transparent ')
      + (t.status === 'done' ? 'bg-sunk text-soft line-through' : late ? 'bg-brick-wash font-semibold text-brick' : 'bg-brand/10 text-ink')}>
      {t.status === 'done' && <CheckCircle size={13} aria-hidden className="shrink-0" />}
      {t.priority === 1 && t.status !== 'done' && <Flag size={12} weight="fill" aria-hidden className="shrink-0" />}
      <span className="truncate">{t.title}</span>
    </span>
  )
}

function Chip({ task: t }: { task: Task }) {
  const { open } = useApp()
  const d = useDraggable({ id: t.id, disabled: t.status === 'done' })
  return (
    <li>
      <button ref={d.setNodeRef} type="button" className={'block w-full min-w-0 select-none [-webkit-touch-callout:none] ' + (d.isDragging ? 'opacity-40' : '')}
        title={t.title} {...d.listeners} onClick={() => open(t.id)}><ChipLook task={t} /></button>
    </li>
  )
}
