import { ArrowRight, Check, CheckCircle, Hourglass, ListChecks, Tray, X } from '@phosphor-icons/react'
import { useRef, type ReactNode } from 'react'
import type { Proposal, ProposalBatch, Task, TaskChange } from '../../../shared/types.ts'
import { Field, ProjectSelect, SaveField } from '../components/Fields.tsx'
import { DatePicker, Select } from '../components/Inputs.tsx'
import { PRIORITY_OPTIONS } from '../components/options.tsx'
import { AddRow, Empty, Folder, Rows } from '../components/TaskList.tsx'
import { Tabs } from '../components/Tabs.tsx'
import { api, Load, plainDate, PRIORITY, STATUS, useApp, useData, useLocation } from '../lib.tsx'

type Of<K extends Proposal['kind']> = Extract<Proposal, { kind: K }>
interface Act { save: (id: number, b: object) => void; decide: (ids: number[], accept: boolean) => void }

export function Proposals() {
  const { boot, run, compose, notify } = useApp()
  const url = useLocation()
  const loose = useData<Task[]>('/tasks?inbox=1')
  const list = useData<ProposalBatch[]>('/proposals')
  // Berurutan, supaya isian yang baru diubah tersimpan sebelum tombol Terima diproses.
  const queue = useRef<Promise<unknown>>(Promise.resolve())
  const next = (fn: () => Promise<unknown>) => { queue.current = queue.current.then(() => run(fn)) }
  const act: Act = {
    save: (id, b) => next(() => api('PATCH', `/proposals/${id}`, b)),
    decide: (ids, accept) => next(() => api('POST', '/proposals/decide', { ids, accept })),
  }
  const assign = async (t: Task, project_id: number) => {
    if (!await run(() => api('PATCH', `/tasks/${t.id}`, { project_id }))) return
    const name = boot.projects.find((p) => p.id === project_id)?.name
    notify(`"${t.title}" masuk ke ${name}`, () => run(() => api('PATCH', `/tasks/${t.id}`, { project_id: null })))
  }
  // Tanpa pilihan di alamat, buka bagian yang ada isinya.
  const isi = url.searchParams.get('isi')
  const tab = isi === 'agent' || isi === 'proyek' ? isi : boot.proposals || !boot.inbox ? 'agent' : 'proyek'
  return (
    <div className="max-w-4xl">
      <h1>Usulan</h1>
      <p className="mt-1 text-soft">Yang belum pasti: kiriman agent AI yang belum kamu terima, dan task yang belum punya proyek.</p>
      <Tabs label="Jenis usulan" path="/usulan" current={tab} items={[['agent', 'Dari agent AI', boot.proposals], ['proyek', 'Tanpa proyek', boot.inbox]]} />
      {tab === 'agent' && <Load from={list} what="usulan dari agent AI">{(batches) => !batches.length ? (
        <Folder title="Tidak ada kiriman">
          <Empty><p>Di agent AI yang terhubung, tempel hasil meeting lalu minta "masukkan ke GarapTask". Daftar tasknya muncul di sini untuk kamu periksa.</p></Empty>
        </Folder>
      ) : (
        <section>
          <h2 className="sr-only">Dari agent AI</h2>
          <p className="mt-4 text-soft">Baru berlaku setelah kamu terima.</p>
          <div className="-mt-2">{batches.map((b) => {
            const ids = b.items.map((x) => x.id)
            return (
              <Folder key={b.id} heading="h3" title={b.title} count={b.items.length} aside={ids.length > 1 && (
                <div className="flex flex-wrap justify-end gap-2 border-t border-line bg-sunk px-5 py-3">
                  <button type="button" className="btn" onClick={() => act.decide(ids, false)}>Tolak semua</button>
                  <button type="button" className="btn btn-main" onClick={() => act.decide(ids, true)}>Terima semua</button>
                </div>
              )}>
                <ul>{b.items.map((x) => (
                  <li key={x.id} className="border-t border-line px-5 py-4 first:border-t-0">
                    {x.kind === 'meeting' ? <MeetingItem x={x} act={act} /> : x.kind === 'task' ? <TaskItem x={x} act={act} /> : <ChangeItem x={x} act={act} />}
                  </li>
                ))}</ul>
              </Folder>
            )
          })}</div>
        </section>
      )}</Load>}
      {tab === 'proyek' && <Load from={loose} what="task tanpa proyek">{(ts) => {
        const open = ts.filter((t) => t.status !== 'done')
        const done = ts.filter((t) => t.status === 'done')
        return <>
          {open.length > 0 && (
            <section>
              <h2 className="sr-only">Belum punya proyek</h2>
              <p className="mt-4 text-soft">Pilih proyeknya supaya masuk menu Task.</p>
              <div className="sheet mt-3 rounded-tl-xl!">
                <Rows tasks={open} showProject={false} actions={(t) => <>
                  <label htmlFor={`s-proj-${t.id}`} className="sr-only">Proyek untuk {t.title}</label>
                  <ProjectSelect id={`s-proj-${t.id}`} className="field sm:w-72!" optional={false} value={null} onChange={(v) => { if (v) assign(t, v) }} />
                </>} />
                <AddRow onClick={() => compose()}>Tambah task</AddRow>
              </div>
            </section>
          )}
          {!open.length && (
            <Folder title="Semua sudah dipilah" icon={Tray}>
              <Empty>
                <p>Task yang kamu simpan tanpa proyek menunggu di sini sampai kamu pilih proyeknya.</p>
              </Empty>
            </Folder>
          )}
          {done.length > 0 && (
            <details className="mt-6">
              <summary className="btn"><CheckCircle size={18} aria-hidden /> Selesai tanpa proyek <span className="text-soft tabular-nums">{done.length}</span></summary>
              <div className="sheet mt-2 rounded-tl-xl!"><Rows tasks={done} showProject={false} /></div>
            </details>
          )}
        </>
      }}</Load>}
    </div>
  )
}

function Decide({ id, name, act }: { id: number; name: string; act: Act }) {
  return (
    <div className="flex gap-2">
      <button type="button" className="btn" onClick={() => act.decide([id], true)}><Check size={16} weight="bold" aria-hidden /> Terima<span className="sr-only"> {name}</span></button>
      <button type="button" className="btn btn-plain" onClick={() => act.decide([id], false)}><X size={16} aria-hidden /> Tolak<span className="sr-only"> {name}</span></button>
    </div>
  )
}

function MeetingItem({ x: { id, payload: p }, act }: { x: Of<'meeting'>; act: Act }) {
  return (
    <div className="grid gap-3">
      <p className="text-sm font-semibold text-soft">Ringkasan meeting</p>
      <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_170px]">
        <Field id={`u-title-${id}`} label="Judul meeting" required><SaveField required id={`u-title-${id}`} value={p.title} maxLength={200} onSave={(title) => act.save(id, { title })} /></Field>
        <Field id={`u-date-${id}`} label="Tanggal" required><DatePicker id={`u-date-${id}`} required clearable={false} value={p.meeting_date} onChange={(meeting_date) => act.save(id, { meeting_date })} /></Field>
      </div>
      <Field id={`u-sum-${id}`} label="Ringkasan" required><SaveField required id={`u-sum-${id}`} rows={5} value={p.summary} maxLength={20000} onSave={(summary) => act.save(id, { summary })} /></Field>
      <Field id={`u-proj-${id}`} label="Disimpan di proyek" required><ProjectSelect id={`u-proj-${id}`} optional={false} planned={p.new_project} value={p.project_id} onChange={(project_id) => act.save(id, { project_id })} /></Field>
      <Decide id={id} name={p.title} act={act} />
    </div>
  )
}

function TaskItem({ x: { id, payload: p }, act }: { x: Of<'task'>; act: Act }) {
  return (
    <div className="grid gap-3">
      <Field id={`u-title-${id}`} label="Task" required><SaveField required id={`u-title-${id}`} className="field font-medium" value={p.title} maxLength={300} onSave={(title) => act.save(id, { title })} /></Field>
      <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_170px_130px]">
        <Field id={`u-proj-${id}`} label="Proyek"><ProjectSelect id={`u-proj-${id}`} planned={p.new_project} value={p.project_id} onChange={(project_id) => act.save(id, { project_id })} /></Field>
        <Field id={`u-due-${id}`} label="Deadline"><DatePicker id={`u-due-${id}`} value={p.due_date ?? ''} onChange={(v) => act.save(id, { due_date: v || null })} /></Field>
        <Field id={`u-prio-${id}`} label="Prioritas">
          <Select id={`u-prio-${id}`} value={String(p.priority)} options={PRIORITY_OPTIONS} onChange={(v) => act.save(id, { priority: Number(v) })} />
        </Field>
      </div>
      {(p.notes || p.subtasks.length > 0 || p.waiting_for || p.labels.length > 0) && (
        <div className="grid gap-1 text-sm text-soft">
          {p.waiting_for && <p className="flex items-center gap-1"><Hourglass size={15} aria-hidden /> Menunggu {p.waiting_for}</p>}
          {p.subtasks.length > 0 && <p className="flex items-start gap-1"><ListChecks size={15} className="mt-0.5 shrink-0" aria-hidden /> Langkah: {p.subtasks.join(', ')}</p>}
          {p.notes && <p className="wrap-anywhere whitespace-pre-wrap">{p.notes}</p>}
          {p.labels.length > 0 && <p className="flex flex-wrap gap-1.5">{p.labels.map((l) => <span key={l} className="rounded bg-sunk px-1.5 text-brand">{l}</span>)}</p>}
        </div>
      )}
      <Decide id={id} name={p.title} act={act} />
    </div>
  )
}

const FIELD: Record<keyof TaskChange, string> = {
  title: 'Judul', notes: 'Catatan', status: 'Status', priority: 'Prioritas', due_date: 'Deadline',
  project_id: 'Proyek', waiting_for: 'Menunggu', check_date: 'Tanggal cek',
}

function ChangeItem({ x: { id, payload: p, task: t }, act }: { x: Of<'change'>; act: Act }) {
  const { boot, open } = useApp()
  const show = (k: keyof TaskChange, v: unknown): ReactNode => {
    if (k === 'project_id') return boot.projects.find((x) => x.id === v)?.name ?? 'Tanpa proyek'
    if (v === null || v === '') return 'kosong'
    if (k === 'status') return STATUS[v as keyof typeof STATUS]
    if (k === 'priority') return PRIORITY[v as keyof typeof PRIORITY]
    return k === 'due_date' || k === 'check_date' ? plainDate(String(v)) : String(v)
  }
  return (
    <div className="grid gap-3">
      <div>
        <button type="button" className="text-left font-medium wrap-anywhere hover:text-brand" onClick={() => open(t.id)}>{t.title}</button>
        <p className="text-sm text-soft">{t.project_name ?? 'Tanpa proyek'}{t.client_name && `, ${t.client_name}`}</p>
      </div>
      <dl className="grid gap-1.5">
        {(Object.keys(p) as (keyof TaskChange)[]).map((k) => (
          <div key={k} className="grid gap-x-3 sm:grid-cols-[110px_minmax(0,1fr)]">
            <dt className="text-sm text-soft">{FIELD[k]}</dt>
            <dd className="flex flex-wrap items-center gap-x-2 wrap-anywhere whitespace-pre-wrap">
              <span className="text-soft">{show(k, t[k])}</span><ArrowRight size={15} aria-label="menjadi" /><b className="font-semibold">{show(k, p[k])}</b>
            </dd>
          </div>
        ))}
      </dl>
      <Decide id={id} name={t.title} act={act} />
    </div>
  )
}
