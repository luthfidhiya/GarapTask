import { ArrowCounterClockwise, Trash as TrashIcon } from '@phosphor-icons/react'
import type { TrashItem } from '../../../shared/types.ts'
import { Delete } from '../components/Delete.tsx'
import { Empty, Folder } from '../components/TaskList.tsx'
import { api, Load, moment, useApp, useData } from '../lib.tsx'

const DAY = 86_400_000

/** Sisa hari sebelum dibuang otomatis, dibulatkan ke atas supaya "1 hari lagi" tidak tiba-tiba hilang. */
const left = (t: TrashItem) => {
  const d = Math.ceil((t.expires_at - Date.now()) / DAY)
  return d <= 1 ? 'dibuang otomatis besok' : `dibuang otomatis ${d} hari lagi`
}

export function Trash() {
  const { run, notify, open } = useApp()
  const data = useData<TrashItem[]>('/trash', true)
  const restore = async (t: TrashItem) => {
    const r = await run(() => api<{ id: number }>('POST', `/trash/${t.id}/restore`, {}))
    if (r) notify(`"${t.title}" dikembalikan`, () => open(r.id), 'Buka')
  }
  return (
    <div className="max-w-3xl">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1>Sampah</h1>
          <p className="mt-2 text-soft">Task yang dihapus disimpan 30 hari, lalu dibuang permanen.</p>
        </div>
        {!!data.data?.length && (
          <Delete what="isi sampah" label="Kosongkan sampah" name={`${data.data.length} task`} onYes={() => api('DELETE', '/trash')}>
            Semua task di Sampah dibuang permanen dan tidak bisa dikembalikan.
          </Delete>
        )}
      </div>
      <Load from={data} what="isi sampah">{(items) => (
        <Folder title="Task yang dihapus" icon={TrashIcon} count={items.length}>
          {items.length ? (
            <ul>
              {items.map((t) => (
                <li key={t.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-line px-5 py-2.5 first:border-t-0">
                  <span className="grid min-w-0 grow gap-0.5">
                    <span className="font-medium wrap-anywhere">{t.title}</span>
                    <span className="text-sm text-soft">{t.place} · dihapus {moment(t.deleted_at)}, {left(t)}</span>
                  </span>
                  <span className="flex gap-1">
                    <button type="button" className="btn" onClick={() => restore(t)}><ArrowCounterClockwise size={18} aria-hidden /> Kembalikan</button>
                    <Delete iconOnly what="task" name={t.title} onYes={() => api('DELETE', `/trash/${t.id}`)}>
                      Task ini dibuang permanen dari Sampah dan tidak bisa dikembalikan.
                    </Delete>
                  </span>
                </li>
              ))}
            </ul>
          ) : <Empty><p>Sampah kosong. Task yang kamu hapus muncul di sini selama 30 hari.</p></Empty>}
        </Folder>
      )}</Load>
    </div>
  )
}
