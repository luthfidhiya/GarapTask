import { Briefcase, Prohibit, User, UserPlus } from '@phosphor-icons/react'
import { useState } from 'react'
import type { Client, Project } from '../../../shared/types.ts'
import { api, navigate, useApp, useSubmit } from '../lib.tsx'
import { Field } from './Fields.tsx'
import { DatePicker, icon, Select } from './Inputs.tsx'
import { FormError, Modal } from './Modal.tsx'

const NEW = 'baru'

function WorkspaceSelect({ id, value, onChange, hint }: { id: string; value: number; onChange: (v: number) => void; hint?: string }) {
  const { boot } = useApp()
  return (
    <Field id={id} label="Workspace" hint={hint} required>
      <Select id={id} required value={String(value)} onChange={(v) => onChange(Number(v))} options={boot.workspaces.map((w) => ({ value: String(w.id), label: w.name, icon: icon(Briefcase) }))} />
    </Field>
  )
}

/** Tambah atau ubah proyek. Client baru bisa dibuat dari sini. */
export function ProjectModal({ project: p, clientId = null, workspaceId, onClose }: { project?: Project; clientId?: number | null; workspaceId?: number; onClose: () => void }) {
  const { boot, scope } = useApp()
  const { busy, error, submit } = useSubmit()
  const first = boot.clients.find((c) => c.id === clientId)?.workspace_id ?? workspaceId ?? scope ?? boot.workspaces[0]!.id
  const [name, setName] = useState(p?.name ?? '')
  const [ws, setWs] = useState(p?.workspace_id ?? first)
  const [client, setClient] = useState(String((p ? p.client_id : clientId) ?? ''))
  const [clientName, setClientName] = useState('')
  const [due, setDue] = useState(p?.due_date ?? '')
  const changed = name !== (p?.name ?? '') || !!clientName

  return (
    <Modal title={p ? 'Ubah proyek' : 'Tambah proyek'} dirty={changed} onClose={onClose}>
      <form className="grid gap-4" onSubmit={async (e) => {
        e.preventDefault()
        const id = await submit(async () => {
          let client_id = client && client !== NEW ? Number(client) : null
          if (client === NEW) {
            client_id = (await api<{ id: number }>('POST', '/clients', { name: clientName, workspace_id: ws })).id
            // Kalau penyimpanan proyek gagal, percobaan berikutnya memakai client yang sudah jadi.
            setClient(String(client_id))
          }
          const body = { name, workspace_id: ws, client_id, due_date: due || null }
          return p ? (await api('PATCH', `/projects/${p.id}`, body), p.id) : (await api<{ id: number }>('POST', '/projects', body)).id
        })
        if (id) { onClose(); navigate(`/proyek/${id}`) }
      }}>
        <Field id="p-name" label="Nama proyek" required>
          <input id="p-name" className="field" required maxLength={100} value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <WorkspaceSelect id="p-ws" value={ws} onChange={(v) => { setWs(v); if (client !== NEW) setClient('') }} />
          <Field id="p-client" label="Client">
            <Select id="p-client" value={client} onChange={setClient} options={[
              { value: '', label: 'Tanpa client', icon: icon(Prohibit) },
              ...boot.clients.filter((c) => c.workspace_id === ws).map((c) => ({ value: String(c.id), label: c.name, icon: icon(User) })),
              { value: NEW, label: 'Buat client baru', icon: icon(UserPlus) },
            ]} />
          </Field>
        </div>
        {client === NEW && (
          <Field id="p-newclient" label="Nama client baru" required>
            <input id="p-newclient" className="field" required maxLength={100} value={clientName} onChange={(e) => setClientName(e.target.value)} />
          </Field>
        )}
        <Field id="p-due" label="Deadline proyek">
          <DatePicker id="p-due" value={due} onChange={setDue} />
        </Field>
        <FormError text={error} />
        <div className="flex justify-end border-t border-line pt-4">
          <button className="btn btn-main" disabled={busy || !name.trim() || (client === NEW && !clientName.trim())}>{p ? 'Simpan perubahan' : 'Simpan proyek'}</button>
        </div>
      </form>
    </Modal>
  )
}

export function ClientModal({ client: c, workspaceId, onClose }: { client?: Client; workspaceId?: number; onClose: () => void }) {
  const { boot, scope } = useApp()
  const { busy, error, submit } = useSubmit()
  const [name, setName] = useState(c?.name ?? '')
  const [ws, setWs] = useState(c?.workspace_id ?? workspaceId ?? scope ?? boot.workspaces[0]!.id)
  return (
    <Modal title={c ? 'Ubah client' : 'Tambah client'} dirty={name !== (c?.name ?? '')} onClose={onClose}>
      <form className="grid gap-4" onSubmit={async (e) => {
        e.preventDefault()
        const body = { name, workspace_id: ws }
        if (await submit(() => c ? api('PATCH', `/clients/${c.id}`, body) : api('POST', '/clients', body))) onClose()
      }}>
        <Field id="g-name" label="Nama client" required>
          <input id="g-name" className="field" required maxLength={100} value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <WorkspaceSelect id="g-ws" value={ws} onChange={setWs} hint={c && 'Semua proyeknya ikut pindah'} />
        <FormError text={error} />
        <div className="flex justify-end"><button className="btn btn-main" disabled={busy || !name.trim()}>Simpan client</button></div>
      </form>
    </Modal>
  )
}
