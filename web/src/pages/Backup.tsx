import { ArrowCounterClockwise, DownloadSimple, HardDrives, UploadSimple } from '@phosphor-icons/react'
import { useRef, useState } from 'react'
import type { BackupFile } from '../../../shared/types.ts'
import { Delete } from '../components/Delete.tsx'
import { FormError, Modal } from '../components/Modal.tsx'
import { Empty, Folder } from '../components/TaskList.tsx'
import { api, ApiError, Load, moment, useApp, useData, useSubmit } from '../lib.tsx'

const size = (b: number) => b < 1024 * 1024 ? `${Math.max(1, Math.round(b / 1024))} KB` : `${(b / 1024 / 1024).toFixed(1).replace('.', ',')} MB`
const origin = (name: string) =>
  name.includes('-sebelum-pulihkan') ? 'Dibuat sebelum memulihkan' : name.includes('-unggahan') ? 'Diunggah' : 'Dibuat manual'

async function upload(file: File) {
  let r: Response
  try {
    r = await fetch('/api/backups/upload', { method: 'PUT', headers: { 'content-type': 'application/octet-stream' }, body: file })
  } catch {
    throw new ApiError(0, 'Server tidak terhubung. Cek koneksi, lalu coba lagi.')
  }
  const data = await r.json().catch(() => null)
  if (!r.ok) throw new ApiError(r.status, data?.error ?? `Server membalas ${r.status}`)
  return data as BackupFile
}

export function Backup() {
  const { run, notify } = useApp()
  const data = useData<BackupFile[]>('/backups', true)
  const [restoring, setRestoring] = useState<BackupFile | null>(null)
  const [busy, setBusy] = useState(false)
  const picker = useRef<HTMLInputElement>(null)

  const make = async () => {
    setBusy(true)
    const r = await run(() => api<BackupFile>('POST', '/backups', {}))
    setBusy(false)
    if (r) notify(`Backup dibuat, ${size(r.size)}`)
  }
  const send = async (file: File) => {
    setBusy(true)
    const r = await run(() => upload(file))
    setBusy(false)
    if (r) notify(`"${file.name}" tersimpan di daftar. Pilih Pulihkan kalau mau memakainya.`)
  }

  return (
    <div className="max-w-3xl">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1>Backup</h1>
          <p className="mt-2 text-soft">Salinan seluruh data, dibuat hanya saat kamu menekan tombol. Unduh dan simpan di tempat lain supaya aman kalau server rusak.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn" disabled={busy} onClick={() => picker.current?.click()}><UploadSimple size={18} aria-hidden /> Unggah</button>
          <button type="button" className="btn btn-main" disabled={busy} onClick={make}><HardDrives size={18} aria-hidden /> Buat backup sekarang</button>
          <input ref={picker} type="file" accept=".db,.sqlite,.sqlite3,application/vnd.sqlite3" className="sr-only" tabIndex={-1} aria-label="Pilih file backup untuk diunggah"
            onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void send(f) }} />
        </div>
      </div>
      <Load from={data} what="daftar backup">{(items) => (
        <Folder title="Backup tersimpan di server" icon={HardDrives} count={items.length}>
          {items.length ? (
            <ul>
              {items.map((b) => (
                <li key={b.name} className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-line px-5 py-2.5 first:border-t-0">
                  <span className="grid min-w-0 grow gap-0.5">
                    <span className="font-medium">{moment(b.created_at)}</span>
                    <span className="text-sm text-soft wrap-anywhere">{origin(b.name)} · {size(b.size)}</span>
                  </span>
                  <span className="flex gap-1">
                    <a className="btn btn-plain size-11 p-0 md:size-9" href={`/api/backups/${b.name}`} download={b.name} title="Unduh" aria-label={`Unduh backup ${moment(b.created_at)}`}><DownloadSimple size={18} aria-hidden /></a>
                    <button type="button" className="btn" onClick={() => setRestoring(b)}><ArrowCounterClockwise size={18} aria-hidden /> Pulihkan</button>
                    <Delete iconOnly what="backup" name={moment(b.created_at)} onYes={() => api('DELETE', `/backups/${b.name}`)}>
                      File backup ini dihapus dari server. Salinan yang sudah kamu unduh tidak terpengaruh.
                    </Delete>
                  </span>
                </li>
              ))}
            </ul>
          ) : <Empty><p>Belum ada backup. Tekan "Buat backup sekarang" untuk membuat yang pertama.</p></Empty>}
        </Folder>
      )}</Load>
      {restoring && <Restore file={restoring} onClose={() => setRestoring(null)} />}
    </div>
  )
}

function Restore({ file, onClose }: { file: BackupFile; onClose: () => void }) {
  const { notify } = useApp()
  const { busy, error, submit } = useSubmit()
  return (
    <Modal narrow title="Pulihkan backup ini?" onClose={onClose}>
      <p className="text-[17px] font-semibold">{moment(file.created_at)}</p>
      <div className="mt-1 grid gap-2 text-soft">
        <p>Semua task, proyek, client, dan usulan sekarang diganti dengan isi backup ini.</p>
        <p>Keadaan sekarang dibackup dulu, jadi kalau salah pilih kamu bisa memulihkannya lagi dari daftar. Kamu tetap masuk di perangkat ini.</p>
      </div>
      {error && <div className="mt-3"><FormError text={error} /></div>}
      <div className="mt-5 flex flex-wrap justify-end gap-2">
        <button type="button" data-focus className="btn" onClick={onClose}>Batal</button>
        <button type="button" className="btn btn-main" disabled={busy} onClick={async () => {
          if (!await submit(() => api('POST', `/backups/${file.name}/restore`, {}))) return
          onClose()
          notify(`Data dipulihkan dari backup ${moment(file.created_at)}`)
        }}><ArrowCounterClockwise size={18} aria-hidden /> {busy ? 'Memulihkan...' : 'Pulihkan'}</button>
      </div>
    </Modal>
  )
}
