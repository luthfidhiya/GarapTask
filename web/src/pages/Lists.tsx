import { CalendarBlank, CaretRight, CheckCircle, Circle, FolderSimple, Hourglass, PencilSimple, PlayCircle, Plus, User, Warning } from '@phosphor-icons/react'
import { useState } from 'react'
import type { Client, Project, Task } from '../../../shared/types.ts'
import { Delete } from '../components/Delete.tsx'
import { ClientModal, ProjectModal } from '../components/ProjectModal.tsx'
import { PageHead, useTrail } from '../components/PageHead.tsx'
import { AddRow, Empty, Folder, Peek, Progress, Rows } from '../components/TaskList.tsx'
import { api, byUrgency, isLate, leaveTo, Link, Load, useApp, useData } from '../lib.tsx'

/** Banyaknya task per proyek di halaman client. Sisanya ada di halaman proyeknya. */
const PEEK = 5

/** Isi satu proyek, dikelompokkan menurut keadaannya. Yang selesai dilipat di bawahnya. */
export function ProjectTasks({ tasks }: { tasks: Task[] }) {
  const { boot, compose } = useApp()
  const open = tasks.filter((t) => t.status !== 'done')
  const done = tasks.filter((t) => t.status === 'done')
  const { now, doing, waiting, next } = byUrgency(open, boot.today)
  const late = now.some((t) => isLate(t, boot.today))
  const groups = [
    { title: !late ? 'Jatuh tempo hari ini' : now.every((t) => isLate(t, boot.today)) ? 'Telat' : 'Telat dan hari ini', icon: late ? Warning : CalendarBlank, alert: late, tasks: now },
    { title: 'Sedang dikerjakan', icon: PlayCircle, tasks: doing },
    { title: 'Menunggu', icon: Hourglass, tasks: waiting },
    { title: next.length === open.length ? 'Task' : 'Berikutnya', icon: Circle, tasks: next },
  ].filter((g) => g.tasks.length)
  return (
    <>
      {groups.map((g, i) => (
        <Folder key={g.title} title={g.title} icon={g.icon} alert={g.alert} count={g.tasks.length}>
          <Rows tasks={g.tasks} showProject={false} doing={g.tasks === now} />
          {i === groups.length - 1 && <AddRow onClick={() => compose()}>Tambah task</AddRow>}
        </Folder>
      ))}
      {!open.length && (
        <Folder title="Task" count={0}>
          <Empty><p>Belum ada task terbuka. Task yang kamu tambah dari halaman ini masuk ke proyek ini.</p><button type="button" className="btn" onClick={() => compose()}><Plus size={18} aria-hidden /> Tambah task</button></Empty>
        </Folder>
      )}
      {done.length > 0 && (
        <details className="mt-6">
          <summary className="btn"><CheckCircle size={18} aria-hidden /> Task selesai <span className="text-soft tabular-nums">{done.length}</span></summary>
          <div className="sheet mt-2 rounded-tl-xl!"><Rows tasks={done} showProject={false} dated /></div>
        </details>
      )}
    </>
  )
}

/** Satu proyek di halaman client: kemajuannya dan beberapa task paling mendesak. */
function ProjectPeek({ project: p, tasks }: { project: Project; tasks: Task[] }) {
  const { boot, compose } = useApp()
  const { now, doing, waiting, next } = byUrgency(tasks, boot.today)
  const top = [...now, ...doing, ...next, ...waiting].slice(0, PEEK)
  const add = () => compose({ project_id: p.id })
  return (
    <Folder title={p.name} href={`/proyek/${p.id}`} count={tasks.length}>
      <div className="@container border-b border-line px-5 py-3">
        <div className="grid gap-x-6 gap-y-1.5 @md:grid-cols-[minmax(0,1fr)_auto] @md:items-center">
          <Progress p={p} />
          {p.overdue > 0 && <span className="inline-flex items-center gap-1 text-sm font-semibold text-brick"><Warning size={15} weight="fill" aria-hidden />{p.overdue} telat</span>}
        </div>
      </div>
      {top.length ? <>
        <Rows tasks={top} showProject={false} doing />
        <div className="flex border-t border-line">
          {tasks.length > PEEK && <Link href={`/proyek/${p.id}`} className="flex min-h-11 flex-1 items-center gap-1.5 px-5 font-semibold text-brand hover:bg-sunk hover:text-brand active:bg-line">Lihat semua {tasks.length}<span className="sr-only"> task {p.name}</span><CaretRight size={14} weight="bold" aria-hidden /></Link>}
          <button type="button" className="flex min-h-11 flex-1 items-center gap-2.5 px-3.5 font-medium text-soft hover:bg-sunk hover:text-ink active:bg-line" onClick={add}><Plus size={17} aria-hidden /> Tambah task<span className="sr-only"> ke {p.name}</span></button>
        </div>
      </> : <Empty><p>Tidak ada task terbuka di proyek ini.</p><button type="button" className="btn" onClick={add}>Tambah task ke {p.name}</button></Empty>}
    </Folder>
  )
}

export function SearchPage({ q }: { q: string }) {
  const { boot, scope } = useApp()
  const tasks = useData<Task[]>('/tasks?q=' + encodeURIComponent(q), true)
  const place = boot.workspaces.find((w) => w.id === scope)?.name
  const here = (id: number | null) => scope === null || id === scope
  const words = q.toLowerCase().split(/\s+/).filter(Boolean)
  const clientOf = (id: number | null) => boot.clients.find((c) => c.id === id)?.name
  const area = (id: number) => boot.workspaces.find((w) => w.id === id)?.name
  const fits = (...text: (string | undefined)[]) => words.length > 0 && words.every((w) => text.join(' ').toLowerCase().includes(w))
  const pages = [
    ...boot.clients.filter((c) => here(c.workspace_id) && fits(c.name)).map((c) => ({ href: `/client/${c.id}`, name: c.name, note: `Client di ${area(c.workspace_id)}`, icon: User })),
    ...boot.projects.filter((p) => here(p.workspace_id) && fits(p.name, clientOf(p.client_id))).map((p) => ({ href: `/proyek/${p.id}`, name: p.name, note: [clientOf(p.client_id) ?? area(p.workspace_id), p.archived && 'arsip'].filter(Boolean).join(', '), icon: FolderSimple })),
  ]
  return (
    <div className="max-w-3xl">
      <PageHead title={`Hasil pencarian "${q}"`} here="Pencarian" crumbs={[]} />
      <Load from={tasks} what="hasil pencarian">{(ts) => {
        const own = ts.filter((t) => here(t.workspace_id))
        const open = own.filter((t) => t.status !== 'done')
        const done = own.filter((t) => t.status === 'done')
        const outside = ts.filter((t) => !here(t.workspace_id))
        if (!ts.length && !pages.length) return <p role="status" className="mt-4">Tidak ada task, proyek, atau client yang cocok dengan "{q}". Coba kata yang lebih pendek.</p>
        return <>
          <p role="status" className="mt-2 text-soft">{own.length} task{place && ` di ${place}`}{pages.length > 0 && `, ${pages.length} proyek dan client`}</p>
          {pages.length > 0 && <Folder title="Proyek dan client" icon={FolderSimple} count={pages.length}><Peek key={q} items={pages}>{(ps) => <ul>{ps.map(({ icon: I, ...p }) => (
            <li key={p.href} className="border-t border-line first:border-t-0"><Link href={p.href} className="flex min-h-11 items-center gap-3 px-5 py-2 hover:bg-sunk active:bg-line"><I size={18} aria-hidden className="shrink-0 text-soft" /><span className="grow font-medium wrap-anywhere">{p.name}</span><span className="text-sm text-soft">{p.note}</span></Link></li>
          ))}</ul>}</Peek></Folder>}
          {open.length > 0 && <Folder title="Belum selesai" icon={Circle} count={open.length}><Peek key={q} size={20} items={open}>{(x) => <Rows tasks={x} doing />}</Peek></Folder>}
          {done.length > 0 && <Folder title="Selesai" icon={CheckCircle} count={done.length}><Peek key={q} size={5} items={done}>{(x) => <Rows tasks={x} dated />}</Peek></Folder>}
          {outside.length > 0 && <Folder title={`Di luar ${place}`} count={outside.length}><Peek key={q} size={5} items={outside}>{(x) => <Rows tasks={x} dated doing />}</Peek></Folder>}
        </>
      }}</Load>
    </div>
  )
}

export function ClientPage({ client: c }: { client: Client }) {
  const { boot } = useApp()
  const tasks = useData<Task[]>(`/tasks?client=${c.id}`)
  const [modal, setModal] = useState<'ubah' | 'proyek' | null>(null)
  const trail = useTrail(c.workspace_id)
  const projects = boot.projects.filter((p) => p.client_id === c.id && !p.archived)
  const all = boot.projects.filter((p) => p.client_id === c.id).length
  return (
    <div className="@container">
      <PageHead title={c.name} crumbs={trail}>
        <button type="button" className="btn" onClick={() => setModal('ubah')}><PencilSimple size={18} aria-hidden /> <span>Ubah<span className="max-sm:sr-only"> client</span></span></button>
        <button type="button" className="btn" onClick={() => setModal('proyek')}><Plus size={18} aria-hidden /> <span><span className="max-sm:sr-only">Tambah </span><span className="max-sm:capitalize">proyek</span></span></button>
        <Delete what="client" name={c.name} onYes={() => api('DELETE', `/clients/${c.id}`)} onDone={() => leaveTo(`/workspace/${c.workspace_id}`)}>
          {all ? `${all} proyek di dalamnya beserta tasknya tidak ikut terhapus. Proyek itu pindah ke "Tanpa client".` : 'Client ini belum punya proyek, jadi tidak ada yang ikut hilang.'}
        </Delete>
      </PageHead>
      <Load from={tasks} what={`task ${c.name}`}>{(ts) => <>
        <div className={projects.length > 1 ? 'grid items-start gap-x-6 @4xl:grid-cols-2' : 'max-w-4xl'}>{projects.map((p) => <ProjectPeek key={p.id} project={p} tasks={ts.filter((t) => t.project_id === p.id && t.status !== 'done')} />)}</div>
        {!projects.length && <p className="mt-4">Client ini belum punya proyek.</p>}
      </>}</Load>
      {modal === 'ubah' && <ClientModal client={c} onClose={() => setModal(null)} />}
      {modal === 'proyek' && <ProjectModal clientId={c.id} onClose={() => setModal(null)} />}
    </div>
  )
}
