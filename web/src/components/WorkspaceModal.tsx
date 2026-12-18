import { ArrowDown, ArrowUp } from '@phosphor-icons/react'
import { useState } from 'react'
import { api, useApp, useSubmit } from '../lib.tsx'
import { Delete } from './Delete.tsx'
import { Field, SaveField } from './Fields.tsx'
import { FormError, Modal } from './Modal.tsx'

export function WorkspaceModal({ onClose }: { onClose: () => void }) {
  const { boot } = useApp()
  const { busy, error, submit } = useSubmit()
  const [name, setName] = useState('')
  const all = boot.workspaces
  const blocked = (w: number) => {
    const clients = boot.clients.filter((c) => c.workspace_id === w).length
    const projects = boot.projects.filter((p) => p.workspace_id === w).length
    const inside = [clients && `${clients} client`, projects && `${projects} proyek`].filter(Boolean).join(' dan ')
    if (inside) return `Masih ada ${inside} di dalamnya. Pindahkan ke workspace lain dulu lewat tombol Ubah di halaman client atau proyek.`
    return all.length === 1 && 'Ini satu-satunya workspace. Harus ada minimal satu.'
  }
  const move = (id: number, index: number) => submit(() => api('PATCH', `/workspaces/${id}`, { index }))
  const square = 'btn btn-plain size-11 p-0 md:size-9'
  return (
    <Modal title="Atur workspace" dirty={!!name.trim()} onClose={onClose}>
      <ul className="grid gap-2">
        {all.map((w, i) => (
          <li key={w.id} className="flex flex-wrap items-center gap-1">
            <div className="min-w-40 grow"><SaveField required aria-label={`Nama workspace ${w.name}`} maxLength={100} value={w.name} onSave={(v) => submit(() => api('PATCH', `/workspaces/${w.id}`, { name: v }))} /></div>
            <button type="button" className={square} aria-label={`Naikkan ${w.name}`} disabled={i === 0} onClick={() => move(w.id, i - 1)}><ArrowUp size={18} aria-hidden /></button>
            <button type="button" className={square} aria-label={`Turunkan ${w.name}`} disabled={i === all.length - 1} onClick={() => move(w.id, i + 1)}><ArrowDown size={18} aria-hidden /></button>
            <Delete iconOnly what="workspace" name={w.name} blocked={blocked(w.id)} onYes={() => api('DELETE', `/workspaces/${w.id}`)}>Workspace ini kosong, jadi tidak ada client atau proyek yang ikut hilang.</Delete>
          </li>
        ))}
      </ul>
      <form className="mt-5 grid gap-4 border-t border-line pt-4" onSubmit={async (e) => {
        e.preventDefault()
        if (await submit(() => api('POST', '/workspaces', { name }))) setName('')
      }}>
        <Field id="w-name" label="Nama workspace baru" required>
          <div className="flex gap-2">
            <input id="w-name" className="field" maxLength={100} value={name} onChange={(e) => setName(e.target.value)} />
            <button className="btn btn-main" disabled={busy || !name.trim()}>Tambah</button>
          </div>
        </Field>
        <FormError text={error} />
      </form>
    </Modal>
  )
}
