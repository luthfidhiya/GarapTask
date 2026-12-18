import { Trash } from '@phosphor-icons/react'
import { useEffect, useState, type ReactNode } from 'react'
import { useApp, useSubmit, type Notice } from '../lib.tsx'
import { FormError, Modal } from './Modal.tsx'

interface Props {
  /** Jenis yang dihapus: task, proyek, client. */
  what: string
  name: string
  /** Apa yang ikut hilang dan apa yang tetap ada. */
  children: ReactNode
  /** Terisi kalau belum bisa dihapus: alasannya menggantikan children. */
  blocked?: ReactNode
  /** Jalan lain yang ditawarkan saat belum bisa dihapus. */
  instead?: { label: string; onClick: () => void }
  iconOnly?: boolean
  /** Tulisan tombol, kalau "Hapus" saja kurang jelas. */
  label?: string
  onYes: () => Promise<unknown>
  onDone?: () => void
}

/** Tombol hapus beserta pop-up konfirmasinya. Tombolnya selalu ada, juga saat belum bisa menghapus. */
export function Delete({ what, name, children, blocked, instead, iconOnly, label = 'Hapus', onYes, onDone }: Props) {
  const { notify } = useApp()
  const { busy, error, submit } = useSubmit()
  const [ask, setAsk] = useState(false)
  const close = () => setAsk(false)
  return <>
    <button type="button" className={'btn btn-plain hover:text-brick' + (iconOnly ? ' size-11 p-0 md:size-9' : '')} title={iconOnly ? `Hapus ${what}` : undefined} aria-label={`Hapus ${what} ${name}`} onClick={() => setAsk(true)}>
      <Trash size={18} aria-hidden />{!iconOnly && label}
    </button>
    {ask && (
      <Modal narrow title={blocked ? `Belum bisa menghapus ${what}` : `Hapus ${what} ini?`} onClose={close}>
        <p className="text-[17px] font-semibold wrap-anywhere">{name}</p>
        <div className="mt-1 text-soft">{blocked ?? children}</div>
        {error && <div className="mt-3"><FormError text={error} /></div>}
        <div className="mt-5 flex flex-wrap justify-end gap-2">
          <button type="button" data-focus className="btn" onClick={close}>{blocked ? 'Tutup' : 'Batal'}</button>
          {blocked ? instead && <button type="button" className="btn btn-main" onClick={() => { close(); instead.onClick() }}>{instead.label}</button> : (
            <button type="button" className="btn btn-danger" disabled={busy} onClick={async () => {
              if (!await submit(onYes)) return
              close()
              notify(`${what[0]!.toUpperCase() + what.slice(1)} "${name}" dihapus`)
              onDone?.()
            }}><Trash size={18} aria-hidden /> Hapus {what}</button>
          )}
        </div>
      </Modal>
    )}
  </>
}

/** Kabar singkat di bawah layar. Waktunya berhenti selama disorot atau difokus. */
export function NoticeBar({ notice, onClose }: { notice: Notice | null; onClose: () => void }) {
  const [hold, setHold] = useState(false)
  useEffect(() => {
    if (!notice || hold) return
    const t = setTimeout(onClose, notice.action ? 10_000 : 5_000)
    return () => clearTimeout(t)
  }, [notice, hold])
  return (
    <div role="status" className="pointer-events-none fixed inset-x-4 bottom-36 z-30 flex justify-center md:bottom-6">
      {notice && (
        <div key={notice.text} className="on-side timbul-bawah pointer-events-auto flex max-w-lg items-center gap-3 rounded-xl bg-side py-1.5 pr-1.5 pl-4 text-side-ink shadow-2xl"
          onMouseEnter={() => setHold(true)} onMouseLeave={() => setHold(false)} onFocus={() => setHold(true)} onBlur={() => setHold(false)}>
          <p className="line-clamp-2 py-1.5 wrap-anywhere">{notice.text}</p>
          {notice.action && <button type="button" className="min-h-11 rounded-lg px-3 font-semibold hover:bg-side-on md:min-h-9" onClick={() => { setHold(false); onClose(); notice.action!() }}>{notice.label ?? 'Urungkan'}</button>}
          <button type="button" className="min-h-11 rounded-lg px-3 text-side-soft hover:bg-side-on md:min-h-9" onClick={() => { setHold(false); onClose() }}>Tutup</button>
        </div>
      )}
    </div>
  )
}
