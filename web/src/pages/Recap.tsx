import { CalendarBlank, CalendarDots, CaretLeft, CaretRight, CheckCircle, FolderOpen, Hourglass, PlayCircle, Warning } from '@phosphor-icons/react'
import { useState, type ReactNode } from 'react'
import { addDays, diffDays, weekStart } from '../../../shared/dates.ts'
import type { Project, Recap as Data, Task, TodayView } from '../../../shared/types.ts'
import { Bars, WeeksChart } from '../components/Charts.tsx'
import { Empty, Folder, Peek, Rows } from '../components/TaskList.tsx'
import { Tabs } from '../components/Tabs.tsx'
import { api, byUrgency, dueText, Link, Load, longDate, plainDate, shortDate, useApp, useData, useLocation } from '../lib.tsx'
import { History } from './History.tsx'

const TABS = ['telat', 'hari-ini', 'dikerjakan', 'dicek', 'mendatang', 'selesai', 'minggu'] as const
type Tab = (typeof TABS)[number]
/** Alamat lama tetap jalan. */
const OLD: Record<string, Tab> = { riwayat: 'selesai', ringkasan: 'minggu' }
/** Deadline proyek dianggap dekat kalau tinggal sekian hari. */
const NEAR = 14
/** Banyaknya baris yang langsung tampil di daftar panjang. */
const MAIN = 15

/** Semua daftar, tiap bagian di tabnya sendiri. Angka dan grafik ringkas ada di Dashboard. */
export function Recap() {
  const { boot, scope, inScope } = useApp()
  const params = useLocation().searchParams
  const asked = params.get('isi') ?? ''
  const tab: Tab = OLD[asked] ?? TABS.find((t) => t === asked) ?? 'telat'
  const place = boot.workspaces.find((w) => w.id === scope)?.name
  const today = useData<TodayView>(inScope('/today'), true)
  const v = today.data
  const n = (x: number | null | undefined) => x || undefined
  return (
    <div className="@container">
      <h1>Rekap{place && ` ${place}`}</h1>
      <Tabs label="Bagian rekap" path="/rekap" current={tab} items={[
        ['telat', 'Telat', n(v?.overdue.length), true],
        ['hari-ini', 'Hari ini', n(v && v.due.length)],
        ['dikerjakan', 'Dikerjakan', n(v && doingOf(v).length)],
        ['dicek', 'Perlu dicek', n(v?.check.length)],
        ['mendatang', 'Mendatang', n(v?.upcoming.length)],
        ['selesai', 'Selesai'],
        ['minggu', 'Per minggu'],
      ]} />
      {tab === 'telat' && <Load from={today} what="task telat">{(v) => <Late v={v} />}</Load>}
      {tab === 'hari-ini' && <Load from={today} what="daftar hari ini">{(v) => <Today v={v} />}</Load>}
      {tab === 'dikerjakan' && <Load from={today} what="task yang dikerjakan">{(v) => <Doing v={v} />}</Load>}
      {tab === 'dicek' && <Load from={today} what="task yang perlu dicek">{(v) => <Check v={v} />}</Load>}
      {tab === 'mendatang' && <Load from={today} what="task mendatang">{(v) => <Coming v={v} />}</Load>}
      {tab === 'selesai' && <History key={scope} />}
      {tab === 'minggu' && <Weekly key={scope} from={params.get('minggu')} />}
    </div>
  )
}

/** Semua task berstatus Doing, termasuk yang juga telat atau jatuh tempo. */
const doingOf = (v: TodayView) => [v.overdue, v.due, v.doing, v.check].flat().filter((t) => t.status === 'doing')

const Nothing = ({ title, children }: { title: string; children: ReactNode }) => <Folder title={title} icon={CheckCircle}><Empty><p>{children}</p></Empty></Folder>

function Late({ v }: { v: TodayView }) {
  const { boot, scope } = useApp()
  const projects = boot.projects
    .filter((p) => !p.archived && (scope === null || p.workspace_id === scope) && p.overdue > 0)
    .sort((a, b) => b.overdue - a.overdue || a.name.localeCompare(b.name))
  if (!v.overdue.length) return <Nothing title="Tidak ada yang telat">Semua task yang punya deadline masih sesuai jadwal.</Nothing>
  return (
    <div className="grid items-start gap-x-6 @3xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] @5xl:gap-x-10">
      <Folder title="Lewat deadline" icon={Warning} alert count={v.overdue.length}><Peek items={v.overdue} size={MAIN}>{(ts) => <Rows report brief tasks={ts} doing />}</Peek></Folder>
      {projects.length > 0 && <ProjectList title="Per proyek" projects={projects} note={(p) => <span className="text-sm font-semibold whitespace-nowrap text-brick">{p.overdue} telat</span>} />}
    </div>
  )
}

/** Yang jatuh tempo hari ini, dan yang sudah selesai hari ini. */
function Today({ v }: { v: TodayView }) {
  const { compose } = useApp()
  const nothing = v.due.length === 0
  return (
    <div className="grid items-start gap-x-6 @3xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] @5xl:gap-x-10">
      <div className="min-w-0">
        {v.due.length > 0 && <Folder title="Jatuh tempo hari ini" icon={CalendarBlank} count={v.due.length}><Peek items={v.due} size={MAIN}>{(ts) => <Rows report brief tasks={ts} doing />}</Peek></Folder>}
        {nothing && (
          <Folder title="Belum ada task untuk hari ini" icon={CalendarBlank}>
            <Empty>
              <p>Task muncul di sini kalau deadline-nya hari ini. Yang telat ada di tab Telat.</p>
              <div className="flex flex-wrap gap-2">
                <button type="button" className="btn btn-main" onClick={() => compose()}>Tambah task</button>
                <Link href="/task" className="btn">Buka Task</Link>
              </div>
            </Empty>
          </Folder>
        )}
      </div>
      <div className="min-w-0">
        <Folder title="Selesai hari ini" icon={CheckCircle} count={v.done.length}>
          {v.done.length ? <Peek items={v.done} size={MAIN}>{(ts) => <Rows report brief tasks={ts} />}</Peek> : <Empty><p>Belum ada yang selesai hari ini.</p></Empty>}
        </Folder>
      </div>
    </div>
  )
}

function Doing({ v }: { v: TodayView }) {
  const u = byUrgency(doingOf(v), useApp().boot.today)
  // Yang telat atau jatuh tempo dulu, lalu sisanya.
  const tasks = [...u.now, ...u.doing]
  if (!tasks.length) return <Nothing title="Tidak ada yang sedang dikerjakan">Task berstatus Doing muncul di sini.</Nothing>
  return <div className="max-w-4xl"><Folder title="Sedang dikerjakan" icon={PlayCircle} count={tasks.length}><Peek items={tasks} size={MAIN}>{(ts) => <Rows report brief tasks={ts} />}</Peek></Folder></div>
}

function Check({ v }: { v: TodayView }) {
  if (!v.check.length) return <Nothing title="Tidak ada yang perlu dicek">Task Menunggu yang tanggal ceknya sudah tiba muncul di sini.</Nothing>
  return <div className="max-w-4xl"><Folder title="Menunggu, waktunya dicek" icon={Hourglass} count={v.check.length}><Peek items={v.check} size={MAIN}>{(ts) => <Rows report brief tasks={ts} />}</Peek></Folder></div>
}

function Weekly({ from }: { from: string | null }) {
  const { boot, scope, inScope } = useApp()
  const current = weekStart(boot.today)
  const [picked, setPicked] = useState<string | null>(() => (from && /^\d{4}-\d{2}-\d{2}$/.test(from) && from <= current ? weekStart(from) : null))
  const start = picked ?? current
  const recap = useData<Data>(inScope(`/recap?week=${start}`), true)
  const title = (w: string) => w === current ? 'Minggu ini' : w === addDays(current, -7) ? 'Minggu lalu' : 'Minggu yang dipilih'
  return (
    // Tinggi minimum menahan posisi gulir saat minggu yang dipilih isinya sedikit.
    <section className="min-h-[75dvh]">
      <Load from={recap} what="rekap minggu">{(r) => {
        const week = r.weeks.find((w) => w.start === r.start)
        const before = r.weeks.find((w) => w.start === addDays(r.start, -7))
        return <>
          <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-xl font-bold">{title(r.start)}</h2>
              <p className="text-soft">{plainDate(r.start)} sampai {plainDate(r.end)}</p>
            </div>
            <div className="flex flex-wrap gap-2">
              {start !== current && <button type="button" className="btn btn-plain" onClick={() => setPicked(null)}>Ke minggu ini</button>}
              <button type="button" className="btn" onClick={() => setPicked(addDays(start, -7))}><CaretLeft size={16} aria-hidden /> Sebelumnya</button>
              <button type="button" className="btn" disabled={start >= current} onClick={() => setPicked(addDays(start, 7))}>Berikutnya <CaretRight size={16} aria-hidden /></button>
            </div>
          </div>
          <p className="mt-3">
            {week && <><b>{week.created} task masuk</b> dan </>}
            {r.done.length ? <><b>{r.done.length} selesai</b>, {r.late.length ? `${r.late.length} di antaranya lewat deadline` : 'tidak ada yang lewat deadline'}</> : <b>belum ada yang selesai</b>}.
            {before && <span className="text-soft"> Seminggu sebelumnya {before.created} masuk, {before.done} selesai.</span>}
          </p>
          <div className="mt-6"><WeeksChart weeks={r.weeks} selected={r.start} onSelect={setPicked} /></div>
          {r.perProject.length > 0 && (
            <div className="mt-10 grid items-start gap-x-12 gap-y-8 lg:grid-cols-2">
              <Bars title="Per proyek" limit={8} rows={r.perProject.map((p) => ({ ...p, id: p.project_id }))} />
              {/* Satu workspace atau satu client saja tidak perlu dibandingkan. */}
              {r.perArea.length > 1 && <Bars title={scope === null ? 'Per workspace' : 'Per client'} rows={r.perArea} />}
            </div>
          )}
        </>
      }}</Load>
    </section>
  )
}

/** Yang jatuh tempo seminggu ke depan dan proyek yang deadline-nya dekat. */
function Coming({ v }: { v: TodayView }) {
  const { boot, scope } = useApp()
  const limit = addDays(boot.today, NEAR)
  const projects = boot.projects
    .filter((p) => !p.archived && (scope === null || p.workspace_id === scope) && !!p.due_date && p.due_date <= limit && !(p.total > 0 && p.done === p.total))
    .sort((a, b) => a.due_date!.localeCompare(b.due_date!))
  return (
      <div className="grid items-start gap-x-8 @3xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <Upcoming tasks={v.upcoming} />
        <ProjectList title={`Deadline proyek ${NEAR} hari ke depan`} projects={projects} empty={`Tidak ada proyek yang deadline-nya sampai ${longDate(limit)}.`}
          note={(p) => <span className={'text-sm whitespace-nowrap ' + (p.due_date! < boot.today ? 'font-semibold text-brick' : 'text-soft')}>{dueText(p.due_date!, boot.today)}</span>} />
      </div>
  )
}

function ProjectList({ title, projects, note, empty }: { title: string; projects: Project[]; note: (p: Project) => ReactNode; empty?: string }) {
  const { boot } = useApp()
  return (
    <Folder title={title} icon={FolderOpen} count={projects.length}>
      {!projects.length ? <Empty><p>{empty}</p></Empty> : <Peek items={projects} size={8}>{(ps) => <ul>{ps.map((p) => (
        <li key={p.id} className="border-t border-line first:border-t-0">
          <Link href={`/proyek/${p.id}`} className="flex min-h-11 items-center gap-3 px-5 py-2 hover:bg-sunk active:bg-line">
            <span className="grid min-w-0 grow gap-0.5">
              <span className="font-medium wrap-anywhere">{p.name}</span>
              <span className="text-sm text-soft">{(boot.clients.find((c) => c.id === p.client_id) ?? boot.workspaces.find((w) => w.id === p.workspace_id))?.name}</span>
            </span>
            {note(p)}
          </Link>
        </li>
      ))}</ul>}</Peek>}
    </Folder>
  )
}

function Upcoming({ tasks }: { tasks: Task[] }) {
  const { boot } = useApp()
  const days = Array.from({ length: 7 }, (_, i) => {
    const day = addDays(boot.today, i + 1)
    return { day, tasks: tasks.filter((t) => t.due_date === day) }
  })
  const most = Math.max(...days.map((d) => d.tasks.length))
  const row = 'grid min-h-11 grid-cols-[14px_8.5rem_minmax(0,1fr)_2ch] items-center gap-3 px-5'
  return (
    <Folder title="Jatuh tempo 7 hari ke depan" icon={CalendarDots} count={tasks.length}>
      {!tasks.length ? <Empty><p>Tidak ada yang jatuh tempo sampai {longDate(days[6]!.day)}.</p></Empty> : <ul>{days.map(({ day, tasks: ts }) => {
        const name = <span><span className="inline-block font-medium first-letter:uppercase">{diffDays(day, boot.today) === 7 ? longDate(day).split(',')[0] : dueText(day, boot.today)}</span> <span className="text-sm text-soft">{shortDate(day)}</span></span>
        return (
          <li key={day} className="border-t border-line first:border-t-0">
            {ts.length ? (
              <details className="group">
                <summary className={row + ' list-none hover:bg-sunk active:bg-line'}>
                  <CaretRight size={14} aria-hidden className="group-open:rotate-90" />{name}
                  <span aria-hidden><span className="block h-2.5 rounded-full bg-brand" style={{ width: `${(ts.length / most) * 100}%` }} /></span>
                  <span className="text-right font-semibold tabular-nums">{ts.length}<span className="sr-only"> task</span></span>
                </summary>
                <div className="border-t border-line bg-ground/40"><Rows report tasks={ts} /></div>
              </details>
            ) : <div className={row + ' text-soft'}><span />{name}<span className="text-sm">Kosong</span><span /></div>}
          </li>
        )
      })}</ul>}
    </Folder>
  )
}
