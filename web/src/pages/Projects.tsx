import { Archive, CalendarBlank, CaretRight, ChatsCircle, FolderPlus, GearSix, Hourglass, PencilSimple, UserPlus, Warning } from '@phosphor-icons/react'
import { useState } from 'react'
import type { Meeting, Project, Task, Workspace } from '../../../shared/types.ts'
import { Delete } from '../components/Delete.tsx'
import { Field, SaveField } from '../components/Fields.tsx'
import { PageHead, useTrail } from '../components/PageHead.tsx'
import { ClientModal, ProjectModal } from '../components/ProjectModal.tsx'
import { Empty, Folder, Progress } from '../components/TaskList.tsx'
import { WorkspaceModal } from '../components/WorkspaceModal.tsx'
import { api, dueText, leaveTo, Link, Linkified, Load, plainDate, useApp, useData } from '../lib.tsx'
import { ProjectTasks } from './Lists.tsx'

function ProjectRow({ p }: { p: Project }) {
  const { boot } = useApp()
  return (
    <li className="@container border-t border-line first:border-t-0">
      <Link href={`/proyek/${p.id}`} className="grid gap-x-6 gap-y-1.5 px-5 py-3.5 hover:bg-sunk active:bg-line @md:grid-cols-[minmax(0,1fr)_minmax(0,260px)] @md:items-center">
        <span className="grid gap-0.5">
          <span className="font-semibold wrap-anywhere">{p.name}</span>
          <span className="flex flex-wrap gap-x-4 text-sm text-soft empty:hidden">
            {p.overdue > 0 && <span className="inline-flex items-center gap-1 font-semibold text-brick"><Warning size={15} weight="fill" aria-hidden />{p.overdue} telat</span>}
            {p.waiting > 0 && <span className="inline-flex items-center gap-1"><Hourglass size={15} aria-hidden />{p.waiting} menunggu</span>}
            {p.due_date && <span className="inline-flex items-center gap-1"><CalendarBlank size={15} aria-hidden />Deadline {dueText(p.due_date, boot.today)}</span>}
          </span>
        </span>
        <Progress p={p} />
      </Link>
    </li>
  )
}

function WorkspaceHead({ workspace: w, projects }: { workspace: Workspace; projects: Project[] }) {
  const overdue = projects.reduce((n, p) => n + p.overdue, 0)
  return (
    <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1 @4xl:flex-col">
      <h2 className="text-2xl font-bold wrap-anywhere"><Link href={`/workspace/${w.id}`} className="inline-flex min-h-11 items-center hover:text-brand md:min-h-0">{w.name}</Link></h2>
      <p className="text-soft tabular-nums">{projects.length} proyek</p>
      {overdue > 0 && <p className="inline-flex items-center gap-1 font-semibold text-brick"><Warning size={16} weight="fill" aria-hidden />{overdue} telat</p>}
    </div>
  )
}

/** Isi satu workspace: satu map per client, lalu proyek tanpa client. */
function ClientFolders({ workspaceId, heading }: { workspaceId: number; heading: 'h2' | 'h3' }) {
  const { boot } = useApp()
  const [addTo, setAddTo] = useState<number | null>(null)
  const own = boot.projects.filter((p) => !p.archived && p.workspace_id === workspaceId)
  const clients = boot.clients.filter((c) => c.workspace_id === workspaceId)
  const loose = own.filter((p) => p.client_id === null)
  const list = (ps: Project[]) => <ul>{ps.map((p) => <ProjectRow key={p.id} p={p} />)}</ul>
  if (!clients.length && !loose.length) return <p className="mt-6 text-soft">Belum ada client atau proyek di sini.</p>
  return (
    <div className={clients.length + (loose.length ? 1 : 0) > 1 ? `grid items-start gap-x-6 ${heading === 'h3' ? '@6xl:grid-cols-2' : '@4xl:grid-cols-2'}` : ''}>
      {clients.map((c) => {
        const projects = own.filter((p) => p.client_id === c.id)
        return (
          <Folder key={c.id} heading={heading} title={c.name} href={`/client/${c.id}`} count={projects.length}>
            {projects.length ? list(projects) : <Empty><p>Belum ada proyek untuk client ini.</p><button type="button" className="btn" onClick={() => setAddTo(c.id)}>Tambah proyek ke {c.name}</button></Empty>}
          </Folder>
        )
      })}
      {loose.length > 0 && <Folder heading={heading} title="Tanpa client" count={loose.length}>{list(loose)}</Folder>}
      {addTo !== null && <ProjectModal clientId={addTo} onClose={() => setAddTo(null)} />}
    </div>
  )
}

function Archived({ workspaceId }: { workspaceId: number | null }) {
  const archived = useApp().boot.projects.filter((p) => p.archived && (workspaceId === null || p.workspace_id === workspaceId))
  if (!archived.length) return null
  return (
    <details className="mt-6">
      <summary className="btn"><Archive size={18} aria-hidden /> Arsip <span className="text-soft tabular-nums">{archived.length}</span></summary>
      <ul className="sheet mt-2 rounded-tl-xl!">{archived.map((p) => <ProjectRow key={p.id} p={p} />)}</ul>
    </details>
  )
}

function Actions({ workspaceId }: { workspaceId?: number }) {
  const [modal, setModal] = useState<'proyek' | 'client' | 'workspace' | null>(null)
  const close = () => setModal(null)
  return <>
    <button type="button" className="btn btn-plain" onClick={() => setModal('workspace')}><GearSix size={18} aria-hidden /> <span>Atur<span className="max-sm:sr-only"> workspace</span></span></button>
    <button type="button" className="btn" onClick={() => setModal('client')}><UserPlus size={18} aria-hidden /> <span><span className="max-sm:sr-only">Tambah </span><span className="max-sm:capitalize">client</span></span></button>
    <button type="button" className="btn" onClick={() => setModal('proyek')}><FolderPlus size={18} aria-hidden /> <span><span className="max-sm:sr-only">Tambah </span><span className="max-sm:capitalize">proyek</span></span></button>
    {modal === 'proyek' && <ProjectModal workspaceId={workspaceId} onClose={close} />}
    {modal === 'client' && <ClientModal workspaceId={workspaceId} onClose={close} />}
    {modal === 'workspace' && <WorkspaceModal onClose={close} />}
  </>
}

export function Projects() {
  const { boot, scope } = useApp()
  const current = boot.workspaces.find((w) => w.id === scope)
  return (
    <div className="@container">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1>Proyek{current && ` ${current.name}`}</h1>
        <div className="flex flex-wrap gap-2"><Actions /></div>
      </div>
      {current ? <ClientFolders workspaceId={current.id} heading="h2" /> : boot.workspaces.map((w) => (
        <section key={w.id} className="mt-8 grid gap-x-8 border-t border-edge/60 pt-5 first-of-type:mt-5 @4xl:grid-cols-[10rem_minmax(0,1fr)]">
          <WorkspaceHead workspace={w} projects={boot.projects.filter((p) => !p.archived && p.workspace_id === w.id)} />
          <div className="min-w-0 @4xl:-mt-6"><ClientFolders workspaceId={w.id} heading="h3" /></div>
        </section>
      ))}
      <Archived workspaceId={scope} />
    </div>
  )
}

/** Halaman satu workspace. Membukanya tidak mengganti pilihan workspace di atas menu. */
export function WorkspacePage({ workspace: w }: { workspace: Workspace }) {
  const trail = useTrail()
  return (
    <div className="@container">
      <PageHead title={w.name} crumbs={trail}><Actions workspaceId={w.id} /></PageHead>
      <ClientFolders workspaceId={w.id} heading="h2" />
      <Archived workspaceId={w.id} />
    </div>
  )
}

function Meetings({ projectId }: { projectId: number }) {
  const { open } = useApp()
  const meetings = useData<Meeting[]>(`/projects/${projectId}/meetings`)
  if (!meetings.data?.length && !meetings.error) return null
  return (
    <Load from={meetings} what="ringkasan meeting">{(ms) => (
      <Folder title="Meeting" icon={ChatsCircle} count={ms.length}>
        {ms.map((m) => (
          <details key={m.id} className="group border-t border-line first:border-t-0">
            <summary className="flex min-h-11 list-none items-center gap-2 px-5 py-2.5 hover:bg-sunk">
              <CaretRight size={14} aria-hidden className="shrink-0 group-open:rotate-90" />
              <span className="grow font-medium wrap-anywhere">{m.title}</span><span className="text-sm whitespace-nowrap text-soft">{plainDate(m.meeting_date)}</span>
            </summary>
            <div className="grid gap-3 px-5 pb-4 pl-11">
              <p className="wrap-anywhere whitespace-pre-wrap">{m.summary}</p>
              {m.tasks.length > 0 && <div>
                <h3 className="text-sm font-medium text-soft">Task dari meeting ini</h3>
                <ul>{m.tasks.map((t) => <li key={t.id}><button type="button" className={'min-h-11 text-left wrap-anywhere hover:text-brand md:min-h-8 ' + (t.done ? 'text-soft line-through' : '')} onClick={() => open(t.id)}>{t.title}</button></li>)}</ul>
              </div>}
              <div className="-ml-3"><Delete what="ringkasan" name={m.title} onYes={() => api('DELETE', `/meetings/${m.id}`)}>Isi ringkasannya hilang dan tidak bisa dikembalikan.{m.tasks.length > 0 && ` ${m.tasks.length} task dari meeting ini tetap ada.`}</Delete></div>
            </div>
          </details>
        ))}
      </Folder>
    )}</Load>
  )
}

export function ProjectPage({ project: p }: { project: Project }) {
  const { run, notify } = useApp()
  const tasks = useData<Task[]>(`/tasks?project=${p.id}`)
  const [editing, setEditing] = useState(false)
  const trail = useTrail(p.workspace_id, p.client_id)
  const [notesOpen, setNotesOpen] = useState(false)
  const save = (b: object) => run(() => api('PATCH', `/projects/${p.id}`, b))
  async function archive(archived: boolean) {
    if (!await save({ archived })) return
    notify(`Proyek "${p.name}" ${archived ? 'diarsipkan' : 'keluar dari arsip'}`, () => save({ archived: !archived }))
  }
  return (
    <div className="@container">
      <PageHead title={p.name} crumbs={trail}>
        <button type="button" className="btn" onClick={() => setEditing(true)}><PencilSimple size={18} aria-hidden /> <span>Ubah<span className="max-sm:sr-only"> proyek</span></span></button>
        <button type="button" className="btn btn-plain" onClick={() => archive(!p.archived)}><Archive size={18} aria-hidden /> {p.archived ? <span>Keluarkan<span className="max-sm:sr-only"> dari arsip</span></span> : 'Arsipkan'}</button>
        <Delete what="proyek" name={p.name}
          blocked={p.total > 0 && (p.archived
            ? `Masih ada ${p.total} task di dalamnya. Hapus atau pindahkan tasknya dulu. Selama diarsipkan, proyek ini tidak muncul di Dashboard dan menu Task.`
            : `Masih ada ${p.total} task di dalamnya. Kalau proyeknya sudah tidak dipakai, arsipkan saja: proyek hilang dari Dashboard dan menu Task, tapi tasknya tetap tersimpan.`)}
          instead={p.archived ? undefined : { label: 'Arsipkan proyek', onClick: () => archive(true) }}
          onYes={() => api('DELETE', `/projects/${p.id}`)} onDone={() => leaveTo(p.client_id ? `/client/${p.client_id}` : `/workspace/${p.workspace_id}`)}>
          {p.notes ? 'Catatan proyeknya ikut hilang dan tidak bisa dikembalikan.' : 'Proyek ini belum punya task. Penghapusan tidak bisa dibatalkan.'}
        </Delete>
      </PageHead>
      <div className="mt-2 flex flex-wrap items-center gap-x-6 gap-y-1">
        <div className="w-full max-w-sm"><Progress p={p} /></div>
        {p.due_date && <p className="inline-flex items-center gap-1.5 text-soft"><CalendarBlank size={17} aria-hidden /> Deadline {plainDate(p.due_date)}</p>}
        {p.overdue > 0 && <p className="inline-flex items-center gap-1.5 font-semibold text-brick"><Warning size={17} weight="fill" aria-hidden /> {p.overdue} telat</p>}
      </div>
      {!!p.archived && <p className="mt-2">Proyek ini diarsipkan. Tasknya tidak muncul di Dashboard dan menu Task.</p>}
      <div className="grid items-start gap-x-8 @4xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div className="min-w-0">
          <Load from={tasks} what={`task ${p.name}`}>{(ts) => <ProjectTasks tasks={ts} />}</Load>
        </div>
        {/* Di layar sempit catatan dilipat di atas task, supaya tidak perlu melewati semua task untuk membacanya. */}
        <div className="min-w-0 @max-4xl:order-first @max-4xl:mt-4">
          <button type="button" className="btn @4xl:hidden" aria-expanded={notesOpen} onClick={() => setNotesOpen(!notesOpen)}><CaretRight size={16} aria-hidden className={notesOpen ? 'rotate-90' : ''} /> Catatan dan meeting</button>
          <div className={notesOpen ? '' : '@max-4xl:hidden'}>
          <Field id="p-notes" label="Catatan proyek" className="mt-4 @4xl:mt-8">
            <SaveField auto id="p-notes" rows={7} value={p.notes} maxLength={50000} placeholder="Link repo, kebutuhan, keputusan" onSave={(notes) => save({ notes })} />
          </Field>
          <Linkified text={p.notes} />
          <Meetings projectId={p.id} />
          </div>
        </div>
      </div>
      {editing && <ProjectModal project={p} onClose={() => setEditing(false)} />}
    </div>
  )
}
