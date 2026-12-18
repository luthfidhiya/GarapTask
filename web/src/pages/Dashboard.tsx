import { Fragment, type ReactNode } from 'react'
import { CalendarDots, CaretRight, ChartBar, FolderOpen, Stack, Warning } from '@phosphor-icons/react'
import { addDays, diffDays, weekStart } from '../../../shared/dates.ts'
import type { Recap, TodayView } from '../../../shared/types.ts'
import { WeeksChart } from '../components/Charts.tsx'
import { Folder } from '../components/TaskList.tsx'
import { dueText, Link, Load, longDate, navigate, shortDate, useApp, useData } from '../lib.tsx'

/** Banyaknya proyek telat yang ditampilkan. Sisanya ada di Rekap. */
const TOP = 5

/** Keadaan sekarang dalam sekali lihat: angka dan grafik saja. Semua daftar ada di Rekap. */
export function Dashboard() {
  const { boot, scope, inScope } = useApp()
  const today = useData<TodayView>(inScope('/today'), true)
  const recap = useData<Recap>(inScope(`/recap?week=${weekStart(boot.today)}`), true)
  const place = boot.workspaces.find((w) => w.id === scope)?.name
  return (
    <div className="@container">
      <div className="flex flex-wrap items-baseline gap-x-4 gap-y-0.5">
        <h1>Dashboard{place && ` ${place}`}</h1>
        <p className="text-lg text-soft">{longDate(boot.today)}</p>
      </div>
      <Load from={today} what="dashboard">{(v) => <>
        <Numbers v={v} />
        {v.elsewhere.length > 0 && <Elsewhere places={v.elsewhere} />}
        <Load from={recap} what="grafik">{(r) => <>
          {/* Kiri grafik waktu, kanan keadaan sekarang. Dua kolom yang masing-masing bertumpuk, supaya tepinya sejajar. */}
          <div className="grid items-start gap-x-6 @3xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] @5xl:gap-x-8">
            <div className="min-w-0">
              <Folder title="Masuk dan selesai, 8 minggu" icon={ChartBar}>
                <div className="px-5 pt-4 pb-2">
                  <WeeksChart title="" weeks={r.weeks} selected={r.start} onSelect={(w) => navigate(`/rekap?isi=minggu&minggu=${w}`)} />
                </div>
              </Folder>
              <Week tasks={v.upcoming} />
            </div>
            <div className="min-w-0">
              <Open totals={r.totals} />
              <LateProjects />
            </div>
          </div>
        </>}</Load>
      </>}</Load>
    </div>
  )
}

/** Semua yang berstatus Doing, di bagian mana pun task itu jatuh. */
const allDoing = (v: TodayView) => [v.overdue, v.due, v.doing].flat().filter((t) => t.status === 'doing').length

function Numbers({ v }: { v: TodayView }) {
  const { boot } = useApp()
  const oldest = v.overdue.reduce((n, t) => Math.max(n, diffDays(boot.today, t.due_date!)), 0)
  const diff = v.week.now - v.week.last
  const cells: [string, number, string, string][] = [
    ['Telat', v.overdue.length, oldest ? `paling lama ${oldest} hari` : 'semua sesuai jadwal', '/rekap?isi=telat'],
    ['Jatuh tempo hari ini', v.due.length, '', '/rekap?isi=hari-ini'],
    ['Sedang dikerjakan', allDoing(v), '', '/rekap?isi=dikerjakan'],
    ['Selesai minggu ini', v.week.now, `minggu lalu ${v.week.last}` + (diff ? ` (${diff > 0 ? '+' : ''}${diff})` : ''), '/rekap?isi=minggu'],
  ]
  return (
    <dl className="sheet mt-5 grid grid-cols-2 rounded-tl-xl! @2xl:grid-cols-4">
      {cells.map(([k, n, note, href], i) => (
        <div key={k} className={'border-line ' + (i % 2 ? 'border-l ' : i ? '@2xl:border-l ' : '') + (i > 1 ? 'border-t @2xl:border-t-0' : '')}>
          <Link href={href} className="group grid h-full content-start px-4 py-4 hover:bg-sunk active:bg-line sm:px-5">
            <dt className="order-2 flex items-center gap-1 font-medium">{k}<CaretRight size={13} weight="bold" aria-hidden className="text-soft group-hover:text-ink" /></dt>
            <dd className={'text-4xl font-bold tabular-nums ' + (i === 0 && n > 0 ? 'text-brick' : '')}>{n}</dd>
            {note && <dd className="order-3 text-sm text-soft">{note}</dd>}
          </Link>
        </div>
      ))}
    </dl>
  )
}

function Elsewhere({ places }: { places: TodayView['elsewhere'] }) {
  return (
    <p className="mt-4 flex flex-wrap items-center gap-x-3 text-brick">
      <Warning size={18} aria-hidden /> Telat di tempat lain:
      {places.map((x) => (
        <Fragment key={x.id ?? 0}>
          <Link href={x.id === null ? '/usulan?isi=proyek' : `/workspace/${x.id}`} className="inline-flex min-h-11 items-center font-semibold hover:text-ink md:min-h-0">{x.id === null ? `${x.count} tanpa proyek` : `${x.count} di ${x.name}`}<CaretRight size={13} weight="bold" aria-hidden className="ml-0.5" /></Link>
        </Fragment>
      ))}
    </p>
  )
}

/** Satu batang bertumpuk: berapa yang belum dimulai, sedang dikerjakan, dan menunggu orang lain. */
function Open({ totals: t }: { totals: Recap['totals'] }) {
  const parts: [string, number, string][] = [['Doing', t.doing, 'bg-brand'], ['Menunggu', t.waiting, 'bg-brand/60'], ['Todo', t.todo, 'bg-edge/35']]
  const sum = t.todo + t.doing + t.waiting
  return (
    <Folder title="Belum selesai" icon={Stack} count={t.open}>
      <div className="px-5 py-4">
        <p className="text-soft"><b className="text-ink tabular-nums">{t.done}</b> dari <span className="tabular-nums">{t.total}</span> task sudah selesai</p>
        {sum > 0 && (
          <div role="img" aria-label={parts.map(([k, n]) => `${k} ${n}`).join(', ')} className="tumbuh-x mt-4 flex h-6 gap-0.5 overflow-hidden rounded-md">
            {parts.map(([k, n, c]) => n > 0 && <span key={k} className={c} style={{ width: `${(n / sum) * 100}%` }} />)}
          </div>
        )}
        <ul className="mt-4 grid gap-2">
          {parts.map(([k, n, c]) => (
            <li key={k} className="flex items-center gap-2">
              <span aria-hidden className={'size-3 rounded-sm ' + c} />
              <span className="grow">{k}</span>
              <span className="font-semibold tabular-nums">{n}</span>
            </li>
          ))}
        </ul>
        <Link href="/task" className="mt-3 inline-flex min-h-11 items-center gap-1 font-semibold text-brand hover:text-brand-deep md:min-h-9">Buka Task<CaretRight size={13} weight="bold" aria-hidden /></Link>
      </div>
    </Folder>
  )
}

/** Banyaknya deadline per hari, supaya hari yang padat kelihatan dari jauh. */
function Week({ tasks }: { tasks: TodayView['upcoming'] }) {
  const { boot } = useApp()
  const days = Array.from({ length: 7 }, (_, i) => {
    const day = addDays(boot.today, i + 1)
    return { day, n: tasks.filter((t) => t.due_date === day).length }
  })
  const most = Math.max(1, ...days.map((d) => d.n))
  return (
    <Folder title="Deadline 7 hari ke depan" icon={CalendarDots} count={tasks.length}>
      <Link href="/rekap?isi=mendatang" aria-label={`Deadline 7 hari ke depan: ${days.map((d) => `${shortDate(d.day)} ${d.n}`).join(', ')}. Buka daftarnya`}
        className="grid grid-cols-7 gap-1 px-3 pt-4 pb-3 hover:bg-sunk active:bg-line sm:px-5">
        {days.map(({ day, n }) => (
          <span key={day} aria-hidden className="flex flex-col items-center">
            <span className="text-sm font-semibold tabular-nums">{n}</span>
            <span className="mt-1 flex h-28 w-full items-end justify-center">
              <span className={'tumbuh w-full max-w-8 rounded-t ' + (n ? 'bg-brand' : 'bg-line')} style={{ height: n ? `${(n / most) * 100}%` : '2px' }} />
            </span>
            <span className="mt-1.5 text-[13px] leading-tight text-soft first-letter:uppercase">{diffDays(day, boot.today) === 1 ? 'besok' : longDate(day).slice(0, 3)}</span>
            <span className="text-[13px] leading-tight text-soft tabular-nums">{day.slice(8).replace(/^0/, '')}</span>
          </span>
        ))}
      </Link>
    </Folder>
  )
}

function LateProjects() {
  const { boot, scope } = useApp()
  const projects = boot.projects
    .filter((p) => !p.archived && (scope === null || p.workspace_id === scope) && p.overdue > 0)
    .sort((a, b) => b.overdue - a.overdue || a.name.localeCompare(b.name))
  const near = boot.projects.filter((p) => !p.archived && (scope === null || p.workspace_id === scope) && !!p.due_date && p.due_date >= boot.today && p.due_date <= addDays(boot.today, 14) && !(p.total > 0 && p.done === p.total))
    .sort((a, b) => a.due_date!.localeCompare(b.due_date!))
  const most = Math.max(1, ...projects.map((p) => p.overdue))
  let more: ReactNode = null
  if (projects.length > TOP) more = <Link href="/rekap?isi=telat" className="inline-flex min-h-11 items-center gap-1 font-semibold text-brand hover:text-brand-deep md:min-h-9">{projects.length - TOP} proyek lain<CaretRight size={13} weight="bold" aria-hidden /></Link>
  return (
    <Folder title="Proyek dengan task telat" icon={FolderOpen} count={projects.length}>
      <div className="px-5 py-4">
        {!projects.length ? <p className="text-soft">Tidak ada proyek yang punya task telat.</p> : (
          <ul className="grid gap-1">
            {projects.slice(0, TOP).map((p) => (
              <li key={p.id}>
                <Link href={`/proyek/${p.id}`} className="-mx-2 grid min-h-11 grid-cols-[minmax(0,9rem)_minmax(0,1fr)] items-center gap-3 rounded-md px-2 hover:bg-sunk active:bg-line md:min-h-9">
                  <span className="truncate">{p.name}</span>
                  <span className="flex items-center gap-2">
                    <span aria-hidden className="tumbuh-x h-2.5 rounded-r bg-brick" style={{ width: `calc((100% - 2.5rem) * ${p.overdue / most})` }} />
                    <span className="text-sm font-semibold text-brick tabular-nums">{p.overdue}<span className="sr-only"> task telat</span></span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
        {more}
        {near.length > 0 && (
          <p className="mt-3 border-t border-line pt-3 text-sm text-soft">
            Deadline proyek terdekat: <Link href={`/proyek/${near[0]!.id}`} className="font-semibold text-brand hover:text-brand-deep">{near[0]!.name}</Link>, {dueText(near[0]!.due_date!, boot.today)}
            {near.length > 1 && <> dan <Link href="/rekap?isi=mendatang" className="font-semibold text-brand hover:text-brand-deep">{near.length - 1} lainnya</Link></>}.
          </p>
        )}
      </div>
    </Folder>
  )
}
