import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Folder, FolderPlus, Tray } from '@phosphor-icons/react'
import type { NewProject } from '../../../shared/types.ts'
import { useApp } from '../lib.tsx'
import { icon, SearchSelect, type Option, type OptionGroup } from './Inputs.tsx'

export function Field({ id, label, hint, required, className = '', children }: {
  id: string; label: string; hint?: ReactNode; required?: boolean; className?: string; children: ReactNode
}) {
  return (
    <div className={'min-w-0 ' + className}>
      <label htmlFor={id} className="field-label">{label}{required && <Star />}</label>
      {children}
      {hint && <p className="mt-1 text-sm text-soft">{hint}</p>}
    </div>
  )
}

const Star = () => <span className="ml-0.5 font-bold text-brick"><span aria-hidden>*</span><span className="sr-only"> (wajib)</span></span>

/**
 * Isian teks yang menyimpan saat ditinggalkan, hanya kalau berubah.
 * Dengan `auto`, juga menyimpan saat berhenti mengetik, pindah tab, atau panelnya ditutup.
 * Untuk `auto`, onSave harus menghasilkan undefined kalau gagal, supaya dicoba lagi.
 */
export function SaveField({ value, onSave, rows, required, auto, onDirty, className = 'field', ...rest }: {
  value: string; onSave: (v: string) => unknown; rows?: number; required?: boolean; className?: string
  auto?: boolean; onDirty?: (dirty: boolean) => void
  id?: string; placeholder?: string; 'aria-label'?: string; maxLength?: number; type?: string
}) {
  const [v, setV] = useState(value)
  const [empty, setEmpty] = useState(false)
  const focused = useRef(false)
  const typed = useRef(value)
  const sent = useRef(value)
  const queue = useRef<Promise<unknown>>(Promise.resolve())
  typed.current = v
  // Jawaban server tidak boleh menimpa yang sedang diketik.
  useEffect(() => { if (!focused.current) { setV(value); sent.current = value } }, [value])

  const ready = () => { const x = typed.current.trim(); return x !== sent.current && !(required && !x) ? x : null }
  async function commit() {
    const x = ready()
    if (x === null) return
    const before = sent.current
    sent.current = x
    const ok = await (queue.current = queue.current.then(() => onSave(x)))
    if (auto && ok === undefined && sent.current === x) sent.current = before
    onDirty?.(ok !== undefined && ready() !== null)
  }
  const latest = useRef(commit)
  latest.current = commit
  useEffect(() => {
    if (!auto) return
    const dirty = ready() !== null
    onDirty?.(dirty)
    if (!dirty) return
    const t = setTimeout(() => latest.current(), 900)
    return () => clearTimeout(t)
  }, [v])
  useEffect(() => {
    if (!auto) return
    const f = () => { if (document.visibilityState === 'hidden') latest.current() }
    document.addEventListener('visibilitychange', f)
    return () => { document.removeEventListener('visibilitychange', f); latest.current() }
  }, [])

  const props = {
    ...rest, className, value: v, 'aria-required': required,
    onChange: (e: { target: { value: string } }) => { setV(e.target.value); setEmpty(false) },
    onFocus: () => { focused.current = true },
    onBlur: () => {
      focused.current = false
      if (required && !v.trim()) { setV(value); sent.current = value; setEmpty(true) }
      else commit()
    },
  }
  return <>
    {rows ? <textarea rows={rows} {...props} /> : <input {...props} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur() }} />}
    {empty && <p role="alert" className="mt-1 text-sm text-brick">Wajib diisi. Isi sebelumnya dikembalikan.</p>}
  </>
}

/** Pilihan proyek yang dikelompokkan per workspace dan client. `planned`: proyek usulan yang belum dibuat. */
export function ProjectSelect({ id, value, onChange, planned, optional = true, className }: {
  id: string; value: number | null; onChange: (v: number | null) => void; planned?: NewProject | null; optional?: boolean; className?: string
}) {
  const { boot, scope } = useApp()
  const shown = boot.projects.filter((p) => !p.archived || p.id === value)
  // Workspace yang sedang dipilih tampil lebih dulu.
  const workspaces = [...boot.workspaces].sort((a, b) => Number(b.id === scope) - Number(a.id === scope))
  const sections = workspaces.flatMap((w) => {
    const own = shown.filter((p) => p.workspace_id === w.id)
    return [
      { key: `w${w.id}`, label: w.name, projects: own.filter((p) => p.client_id === null) },
      ...boot.clients.filter((c) => c.workspace_id === w.id).map((c) => ({ key: `c${c.id}`, label: `${w.name}, ${c.name}`, projects: own.filter((p) => p.client_id === c.id) })),
    ]
  }).filter((s) => s.projects.length)
  const options: (Option | OptionGroup)[] = sections.map((x) => ({
    label: x.label, options: x.projects.map((p) => ({ value: String(p.id), label: p.name, icon: icon(Folder) })),
  }))
  if (optional) options.unshift({ value: '', label: 'Tanpa proyek', icon: icon(Tray) })
  if (planned) options.unshift({
    value: 'baru', icon: icon(FolderPlus),
    label: 'Proyek baru: ' + [boot.workspaces.find((w) => w.id === planned.workspace_id)?.name, planned.client, planned.name].filter(Boolean).join(', '),
  })
  return <SearchSelect id={id} className={className} placeholder="Pilih proyek" search="Cari proyek atau client" required={!optional} value={planned ? 'baru' : value ? String(value) : ''} options={options}
    onChange={(v) => { if (v !== 'baru') onChange(v ? Number(v) : null) }} />
}
