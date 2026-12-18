import { DndContext, DragOverlay, MouseSensor, pointerWithin, TouchSensor, useDroppable, useSensor, useSensors, type CollisionDetection, type DragEndEvent } from '@dnd-kit/core'
import { SortableContext, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { CalendarBlank, CaretRight, CheckCircle, Circle, Flag, Hourglass, Kanban, ListBullets, PlayCircle, Plus, Warning, X, type Icon } from '@phosphor-icons/react'
import { useEffect, useState } from 'react'
import type { Status, Task } from '../../../shared/types.ts'
import { Field } from '../components/Fields.tsx'
import { DatePicker, filterField, Select } from '../components/Inputs.tsx'
import { Modal } from '../components/Modal.tsx'
import { Calendar } from '../components/Calendar.tsx'
import { AddRow, Due, Empty, Folder, Meta, Rows } from '../components/TaskList.tsx'
import { api, isLate, Link, Load, STATUS, useApp, useData } from '../lib.tsx'

const COLUMNS: [Status, Icon, string][] = [
  ['todo', Circle, 'Belum ada yang antre.'],
  ['doing', PlayCircle, 'Geser task ke sini saat mulai dikerjakan.'],
  ['waiting', Hourglass, 'Task yang tertahan orang lain ditaruh di sini.'],
  ['done', CheckCircle, 'Belum ada yang selesai dalam 14 hari terakhir.'],
]

// Tujuan mengikuti posisi penunjuk: kartu dulu, lalu kolom kosongnya.
const underPointer: CollisionDetection = (args) => {
  const hits = pointerWithin(args)
  const cards = hits.filter((h) => typeof h.id === 'number')
  return cards.length ? cards : hits
}
// Pilihan filter bertahan selama tab terbuka.
const NONE = { client: '', project: '', label: '', late: false, high: false }
let saved = { scope: null as number | null, ...NONE }

// Tampilan terakhir yang dipilih, diingat di perangkat ini.
type View = 'papan' | 'daftar' | 'kalender'
const VIEW_KEY = 'tampilan-task'
const savedView = (): View => { const v = localStorage.getItem(VIEW_KEY); return v === 'daftar' || v === 'kalender' ? v : 'papan' }

function ViewSwitch({ view, onChange }: { view: View; onChange: (v: View) => void }) {
  const opt = (v: View, I: Icon, label: string) => (
    <button type="button" className="btn btn-plain px-3 md:min-h-8" aria-pressed={view === v} onClick={() => onChange(v)}><I size={17} aria-hidden /> {label}</button>
  )
  return <div role="group" aria-label="Tampilan" className="inline-flex gap-0.5 rounded-lg border border-edge bg-surface p-0.5">{opt('papan', Kanban, 'Papan')}{opt('daftar', ListBullets, 'Daftar')}{opt('kalender', CalendarBlank, 'Kalender')}</div>
}

/** Mode daftar: isi dan filternya sama dengan papan, dikelompokkan per status. */
function TaskLists({ tasks, filtered, projectId }: { tasks: Task[]; filtered: boolean; projectId: number | null }) {
  const { compose } = useApp()
  return <>
    {COLUMNS.map(([s, I, empty]) => {
      const list = tasks.filter((t) => t.status === s)
      return (
        <Folder key={s} title={STATUS[s]} icon={I} count={list.length}>
          {s === 'done' && (
            <p className="flex flex-wrap items-center justify-between gap-x-3 border-b border-line px-5 text-sm text-soft">
              14 hari terakhir
              <Link href="/rekap?isi=selesai&rentang=semua" className="inline-flex min-h-11 items-center gap-1 font-semibold text-brand hover:text-brand-deep md:min-h-9">Lebih lama <CaretRight size={13} weight="bold" aria-hidden /></Link>
            </p>
          )}
          {list.length ? <Rows tasks={list} dated={s === 'done'} /> : <Empty><p>{filtered ? 'Tidak ada yang cocok dengan filter.' : empty}</p></Empty>}
          {(s === 'todo' || s === 'doing') && <AddRow onClick={() => compose({ status: s, project_id: projectId })}>Tambah ke {STATUS[s]}</AddRow>}
        </Folder>
      )
    })}
  </>
}

const CARD = 'grid w-full gap-1 rounded-lg border bg-surface px-3 py-2.5 text-left select-none '
function Card({ task: t }: { task: Task }) {
  return <>
    <span className={'wrap-anywhere ' + (t.status === 'done' ? 'text-soft line-through' : 'font-medium')}>{t.title}</span>
    <Meta task={t} />
    <span className="flex flex-wrap justify-between gap-x-3 text-sm text-soft"><span className="wrap-anywhere">{t.project_name}{t.client_name && `, ${t.client_name}`}</span><Due task={t} /></span>
  </>
}

function Item({ task }: { task: Task }) {
  const { open, openId } = useApp()
  const s = useSortable({ id: task.id, data: { status: task.status } })
  const edge = s.isOver && !s.isDragging ? 'border-brand ring-2 ring-brand ' : openId === task.id ? 'border-brand ' : 'border-line hover:border-edge active:border-brand '
  return (
    <li ref={s.setNodeRef} style={{ transform: CSS.Translate.toString(s.transform), transition: s.transition }} className={'pb-2 ' + (s.isDragging ? 'opacity-40' : '')}>
      <button type="button" className={CARD + edge + '[-webkit-touch-callout:none]'} {...s.listeners} onClick={() => open(task.id)}><Card task={task} /></button>
    </li>
  )
}

function Column({ status, icon: I, empty, tasks, projectId }: { status: Status; icon: Icon; empty: string; projectId: number | null; tasks: Task[] }) {
  const { compose } = useApp()
  const { setNodeRef, isOver } = useDroppable({ id: status, data: { status } })
  return (
    <section ref={setNodeRef} className="flex min-w-0 snap-start flex-col">
      <div className="tab self-start"><I size={18} aria-hidden /><h2>{STATUS[status]}</h2><span className="font-normal tabular-nums">{tasks.length}</span></div>
      <div className={'flex min-h-48 grow flex-col rounded-xl rounded-tl-none border border-line ' + (isOver ? 'bg-line' : 'bg-sunk')}>
        {status === 'done' && (
          <p className="flex flex-wrap items-center justify-between gap-x-3 border-b border-line px-3.5 text-sm text-soft">
            14 hari terakhir
            <Link href="/rekap?isi=selesai&rentang=semua" className="inline-flex min-h-11 items-center gap-1 font-semibold text-brand hover:text-brand-deep md:min-h-9">Lebih lama <CaretRight size={13} weight="bold" aria-hidden /></Link>
          </p>
        )}
        <div className="max-h-[70dvh] overflow-y-auto p-2 pb-0 md:max-h-[max(20rem,calc(100dvh-20rem))]">
        <SortableContext id={status} items={tasks.map((t) => t.id)} strategy={verticalListSortingStrategy}>
          <ul>{tasks.map((t) => <Item key={t.id} task={t} />)}</ul>
        </SortableContext>
        {!tasks.length && <p className="px-2 py-1.5 text-sm text-soft">{empty}</p>}
        </div>
        {(status === 'todo' || status === 'doing') && (
          <button type="button" className="btn btn-plain m-1 justify-start hover:bg-line" onClick={() => compose({ status, project_id: projectId })}><Plus size={16} aria-hidden /> Tambah ke {STATUS[status]}</button>
        )}
      </div>
    </section>
  )
}

interface Move { id: number; status: Status; before_id: number | null }

export function Board() {
  const { boot, run, scope, inScope } = useApp()
  const [view, setView] = useState(savedView)
  const pick = (v: View) => { localStorage.setItem(VIEW_KEY, v); setView(v) }
  const [f, setF] = useState(() => (saved.scope === scope ? saved : (saved = { scope, ...NONE })))
  const filter = (x: Partial<typeof saved>) => setF((saved = { ...f, ...x }))
  const params = new URLSearchParams({ board: '1' })
  for (const k of ['client', 'project', 'label'] as const) if (f[k]) params.set(k, f[k])
  const server = useData<Task[]>(inScope('/tasks?' + params))
  const [tasks, setTasks] = useState<Task[]>([])
  useEffect(() => { if (server.data) setTasks(server.data) }, [server.data])
  const [dragId, setDragId] = useState<number | null>(null)
  const [waiting, setWaiting] = useState<Move | null>(null)
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 220, tolerance: 8 } }),
  )
  const clients = boot.clients.filter((c) => scope === null || c.workspace_id === scope)
  const projects = boot.projects.filter((p) => !p.archived && (scope === null || p.workspace_id === scope) && (!f.client || String(p.client_id) === f.client))

  function apply(m: Move, extra: object = {}) {
    // Tampilkan hasilnya dulu. Data server menyusul lewat run().
    setTasks((ts) => {
      const t = ts.find((x) => x.id === m.id)
      if (!t) return ts
      const rest = ts.filter((x) => x.id !== m.id)
      const at = m.before_id === null ? rest.length : rest.findIndex((x) => x.id === m.before_id)
      return rest.toSpliced(at, 0, { ...t, ...extra, status: m.status })
    })
    run(() => api('POST', `/tasks/${m.id}/move`, { status: m.status, before_id: m.before_id, ...extra }))
  }

  function onDragEnd({ active, over }: DragEndEvent) {
    setDragId(null)
    if (!over || over.id === active.id) return
    const id = Number(active.id)
    const from = tasks.find((t) => t.id === id)
    const status = over.data.current?.status as Status | undefined
    if (!from || !status) return
    let before_id = typeof over.id === 'number' ? over.id : null
    if (from.status === status && before_id !== null) {
      const col = tasks.filter((t) => t.status === status).map((t) => t.id)
      // Digeser ke bawah: task mendarat setelah task yang dituju.
      if (col.indexOf(id) < col.indexOf(before_id)) before_id = col[col.indexOf(before_id) + 1] ?? null
    }
    // Kolom Done selalu urut dari yang terakhir selesai.
    if (status === 'done') {
      if (from.status === 'done') return
      before_id = tasks.find((t) => t.status === 'done')?.id ?? null
    }
    const m = { id, status, before_id }
    if (status === 'waiting' && from.status !== 'waiting') setWaiting(m)
    else apply(m)
  }

  const late = (t: Task) => t.status !== 'done' && isLate(t, boot.today)
  const high = (t: Task) => t.priority === 1
  const shown = tasks.filter((t) => (!f.late || late(t)) && (!f.high || high(t)))
  const count = (test: (t: Task) => boolean) => tasks.filter((t) => t.status !== 'done' && test(t)).length
  const dragged = tasks.find((t) => t.id === dragId)
  const filtered = !!(f.client || f.project || f.label || f.late || f.high)
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2"><h1>Task</h1><ViewSwitch view={view} onChange={pick} /></div>
      {/* Di bawah 1280 px satu baris yang digeser ke samping; kotak yang terpotong di tepi kanan menandakan masih ada isinya. */}
      <div role="group" aria-label="Filter" className="-mx-4 flex w-[calc(100%+2rem)] items-center gap-2 overflow-x-auto px-4 py-1 [scrollbar-width:none] sm:-mx-6 sm:w-[calc(100%+3rem)] sm:px-6 md:-mx-6 lg:-mx-8 lg:w-[calc(100%+4rem)] lg:px-8 xl:mx-0 xl:ml-auto xl:w-auto xl:flex-wrap xl:justify-end xl:overflow-visible xl:p-0">
        {/* Layar lebar: tempatnya selalu ada di ujung kiri, jadi tidak ada yang bergeser saat tombol ini muncul.
            Layar sempit: hanya muncul saat ada filter, supaya baris tetap rata kiri dengan judul. */}
        <button type="button" aria-label="Hapus filter" className={'btn btn-plain shrink-0 max-sm:w-11 max-sm:p-0 ' + (filtered ? '' : 'max-xl:hidden xl:invisible')} onClick={() => filter(NONE)}><X size={16} aria-hidden /><span aria-hidden className="hidden sm:inline">Hapus filter</span></button>
        <button type="button" className="btn shrink-0" aria-pressed={f.late} onClick={() => filter({ late: !f.late })}><Warning size={17} aria-hidden className="hidden sm:block" /> Telat <span className="min-w-[2ch] tabular-nums">{count(late)}</span></button>
        <button type="button" className="btn shrink-0 whitespace-nowrap" aria-pressed={f.high} onClick={() => filter({ high: !f.high })}><Flag size={17} aria-hidden className="hidden sm:block" /> Prioritas tinggi <span className="min-w-[2ch] tabular-nums">{count(high)}</span></button>
        <Select id="f-client" label="Client" className={filterField(f.client, 'w-32! shrink-0 sm:w-40!')} value={f.client} onChange={(client) => filter({ client, project: '' })} options={[{ value: '', label: 'Semua client', short: 'Client' }, ...clients.map((c) => ({ value: String(c.id), label: c.name }))]} />
        <Select id="f-project" label="Proyek" className={filterField(f.project, 'w-36! shrink-0 sm:w-44!')} value={f.project} onChange={(project) => filter({ project })} options={[{ value: '', label: 'Semua proyek', short: 'Proyek' }, ...projects.map((p) => ({ value: String(p.id), label: p.name }))]} />
        <Select id="f-label" label="Label" className={filterField(f.label, 'w-32! shrink-0 sm:w-36!')} value={f.label} onChange={(label) => filter({ label })} options={[{ value: '', label: 'Semua label', short: 'Label' }, ...boot.labels.map((l) => ({ value: l, label: l }))]} />
      </div>
      </div>
      {view === 'kalender' && <Calendar query={new URLSearchParams([...params].filter(([k]) => k !== 'board'))} keep={(t) => (!f.late || late(t)) && (!f.high || high(t))} filtered={filtered} projectId={Number(f.project) || null}
        undated={tasks.filter((t) => t.status !== 'done' && !t.due_date && (!f.high || high(t))).length} />}
      {view !== 'kalender' && <Load from={server} what="task">{() => view === 'daftar' ? <TaskLists tasks={shown} filtered={filtered} projectId={Number(f.project) || null} /> : (
        <DndContext sensors={sensors} collisionDetection={underPointer} onDragStart={(e) => setDragId(Number(e.active.id))}
          onDragCancel={() => setDragId(null)} onDragEnd={onDragEnd}>
          <div className="-mx-4 mt-5 grid snap-x auto-cols-[80vw] grid-flow-col gap-3 overflow-x-auto scroll-px-4 px-4 pb-3 sm:-mx-1 sm:auto-cols-[minmax(230px,1fr)] sm:scroll-px-1 sm:px-1">
            {COLUMNS.map(([s, icon, empty]) => <Column key={s} status={s} projectId={Number(f.project) || null} icon={icon} empty={filtered ? 'Tidak ada yang cocok dengan filter.' : empty} tasks={shown.filter((t) => t.status === s)} />)}
          </div>
          <DragOverlay dropAnimation={null}>{dragged && <div className={CARD + 'cursor-grabbing border-brand shadow-xl'}><Card task={dragged} /></div>}</DragOverlay>
        </DndContext>
      )}</Load>}
      {waiting && <WaitingModal onClose={() => setWaiting(null)} onSave={(x) => { apply(waiting, x); setWaiting(null) }} />}
    </>
  )
}

function WaitingModal({ onClose, onSave }: { onClose: () => void; onSave: (x: { waiting_for: string; check_date: string | null }) => void }) {
  const { boot } = useApp()
  const [who, setWho] = useState('')
  const [check, setCheck] = useState('')
  return (
    <Modal title="Pindah ke Menunggu" onClose={onClose}>
      <p className="mb-4 text-soft">Keduanya boleh dikosongkan.</p>
      <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); onSave({ waiting_for: who.trim(), check_date: check || null }) }}>
        <Field id="w-who" label="Menunggu siapa"><input id="w-who" className="field" maxLength={200} value={who} onChange={(e) => setWho(e.target.value)} placeholder="Nama orang atau tim" /></Field>
        <Field id="w-check" label="Tanggal cek" hint="Task muncul di Dashboard pada tanggal ini."><DatePicker id="w-check" min={boot.today} value={check} onChange={setCheck} /></Field>
        <div className="flex justify-end gap-2"><button type="button" className="btn" onClick={onClose}>Batal</button><button className="btn btn-main">Pindahkan</button></div>
      </form>
    </Modal>
  )
}
