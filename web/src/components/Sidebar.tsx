import { Briefcase, CaretRight, CaretUp, DotsThreeCircle, GearSix, SquaresFour } from '@phosphor-icons/react'
import * as Popover from '@radix-ui/react-popover'
import { useEffect, useState, type ReactNode } from 'react'
import type { Client, Project, Workspace } from '../../../shared/types.ts'
import { Link, useApp } from '../lib.tsx'
import { icon, Select } from './Inputs.tsx'

export const SIDE_ITEM = 'flex min-h-9 items-center gap-2.5 rounded-lg px-3 wrap-anywhere hover:bg-side-on active:bg-side-on aria-[current=page]:bg-side-on aria-[current]:font-bold'

export const openCount = (ps: Project[]) => ps.reduce((n, p) => n + p.total - p.done, 0)
const Count = ({ n }: { n: number }) => n > 0 && <span className="text-sm font-normal tabular-nums text-side-soft"><span className="sr-only">Belum selesai: </span>{n}</span>

export function WorkspacePicker({ id, className }: { id: string; className: string }) {
  const { boot, scope, setScope } = useApp()
  return (
    <>
      <label htmlFor={id} className="sr-only">Workspace yang ditampilkan</label>
      <Select id={id} className={className} value={scope ? String(scope) : ''} onChange={(v) => setScope(v ? Number(v) : null)}
        options={[{ value: '', label: 'Semua workspace', icon: icon(SquaresFour) }, ...boot.workspaces.map((w) => ({ value: String(w.id), label: w.name, icon: icon(Briefcase) }))]} />
    </>
  )
}

function Fold({ name, open, onClick }: { name: string; open: boolean; onClick: () => void }) {
  return (
    <button type="button" className="grid min-h-9 w-8 shrink-0 place-items-center rounded-lg text-side-soft hover:bg-side-on active:bg-side-on" aria-expanded={open} aria-label={`Isi ${name}`} onClick={onClick}>
      <CaretRight size={14} aria-hidden className={'putar transition-transform duration-200 ' + (open ? 'rotate-90' : '')} />
    </button>
  )
}

/** Pohon workspace, client, dan proyek. Klik nama membuka halamannya, klik panah melipat. Tidak pernah mengganti pilihan workspace. */
export function Structure({ workspace, client, project, onManage }: { workspace?: Workspace; client?: Client; project?: Project; onManage: () => void }) {
  const { boot, scope } = useApp()
  const here = workspace?.id ?? (project ?? client)?.workspace_id
  const hereClient = client?.id ?? project?.client_id
  const [folds, setFolds] = useState<Record<string, boolean>>({})
  // Cabang halaman yang dibuka ikut terbentang, dan tetap begitu sampai dilipat sendiri.
  useEffect(() => {
    setFolds((f) => ({ ...f, ...(scope && { ['w' + scope]: true }), ...(here && { ['w' + here]: true }), ...(hereClient && { ['c' + hereClient]: true }) }))
  }, [scope, here, hereClient, project?.id])
  const toggle = (key: string) => setFolds((f) => ({ ...f, [key]: !f[key] }))
  const active = boot.projects.filter((p) => !p.archived)
  const link = (p: Project) => (
    <Link key={p.id} href={`/proyek/${p.id}`} aria-current={project?.id === p.id ? 'page' : undefined} className={SIDE_ITEM + ' ml-8 pl-1.5!'}>
      <span className="grow">{p.name}</span><Count n={p.total - p.done} />
    </Link>
  )
  const row = (key: string, name: string, href: string, current: 'page' | true | undefined, projects: Project[]) => (
    <div className="flex">
      <Fold name={name} open={!!folds[key]} onClick={() => toggle(key)} />
      <Link href={href} aria-current={current} className={SIDE_ITEM + ' min-w-0 grow pl-1.5!'}>
        <span className="grow">{name}</span><Count n={openCount(projects)} />
      </Link>
    </div>
  )
  const branch = (own: Project[], clients: Client[]) => (
    <div className="mb-1 ml-3 grid gap-0.5 border-l border-side-on pl-1">
      {clients.map((c) => {
        const projects = own.filter((p) => p.client_id === c.id)
        return (
          <div key={c.id} className="grid gap-0.5">
            {row('c' + c.id, c.name, `/client/${c.id}`, client?.id === c.id ? 'page' : hereClient === c.id ? true : undefined, projects)}
            {folds['c' + c.id] && (projects.length ? projects.map(link) : <p className="ml-8 px-1.5 py-1 text-sm text-side-soft">Belum ada proyek</p>)}
          </div>
        )
      })}
      {own.filter((p) => p.client_id === null).map(link)}
      {!clients.length && !own.length && <p className="px-3 py-1 text-sm text-side-soft">Belum ada client atau proyek</p>}
    </div>
  )
  return (
    <nav aria-label="Workspace, client, dan proyek" className="grid gap-0.5">
      <p className="px-3 pb-1 text-sm text-side-soft">Workspace</p>
      {boot.workspaces.filter((w) => scope === null || w.id === scope || w.id === here).map((w) => {
        const own = active.filter((p) => p.workspace_id === w.id)
        return (
          <div key={w.id} className="grid gap-0.5">
            {row('w' + w.id, w.name, `/workspace/${w.id}`, workspace?.id === w.id ? 'page' : here === w.id ? true : undefined, own)}
            {folds['w' + w.id] && branch(own, boot.clients.filter((c) => c.workspace_id === w.id))}
          </div>
        )
      })}
      <button type="button" className={SIDE_ITEM + ' text-sm text-side-soft'} onClick={onManage}><GearSix size={16} aria-hidden /> Atur workspace</button>
    </nav>
  )
}

export const MORE_ITEM = 'flex min-h-11 md:min-h-10 w-full items-center gap-2.5 rounded-lg px-3 text-left hover:bg-sunk active:bg-sunk aria-[current=page]:font-bold aria-[current=page]:text-brand'

/**
 * Menu yang jarang dipakai, dikumpulkan di satu tombol di dasar menu samping
 * supaya pohon workspace punya ruang. `children` berisi isi daftarnya, `active` menandai kalau halaman sekarang ada di dalamnya.
 */
/** Menu Lainnya. Di menu samping membuka ke atas selebar tombolnya; di HP berupa tombol ikon di pojok kanan atas yang membuka ke bawah. */
export function More({ active, compact, children }: { active: boolean; compact?: boolean; children: (close: () => void) => ReactNode }) {
  const [open, setOpen] = useState(false)
  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      {compact ? (
        <Popover.Trigger aria-label="Lainnya" title="Lainnya" className={'btn btn-plain size-11 shrink-0 p-0' + (active || open ? ' bg-sunk text-ink' : '')}>
          <DotsThreeCircle size={24} aria-hidden weight={active ? 'fill' : 'regular'} />
        </Popover.Trigger>
      ) : (
        <Popover.Trigger className={SIDE_ITEM + ' w-full' + (active ? ' bg-side-on font-bold' : '')}>
          <DotsThreeCircle size={20} aria-hidden weight={active ? 'fill' : 'regular'} /><span className="grow text-left">Lainnya</span>
          <CaretUp size={14} aria-hidden className={'putar text-side-soft transition-transform duration-200 ' + (open ? 'rotate-180' : '')} />
        </Popover.Trigger>
      )}
      <Popover.Portal>
        <Popover.Content side={compact ? 'bottom' : 'top'} align={compact ? 'end' : 'start'} sideOffset={6} collisionPadding={8}
          className={'lapis z-50 grid gap-0.5 rounded-xl border border-line bg-surface p-1.5 text-ink shadow-xl outline-none ' + (compact ? 'w-56' : 'w-[var(--radix-popover-trigger-width)]')}>
          {children(() => setOpen(false))}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  )
}
