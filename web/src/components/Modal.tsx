import { X } from '@phosphor-icons/react'
import { useEffect, useRef, useState, type ReactNode } from 'react'

/** Pop-up di atas <dialog> bawaan: fokus terkunci di dalam dan Esc menutup. */
export function Modal({ title, narrow, dirty = false, onClose, children }: { title: string; narrow?: boolean; dirty?: boolean; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  const [ask, setAsk] = useState(false)
  useEffect(() => {
    const opener = document.activeElement
    ref.current?.showModal()
    // showModal memilih tombol Tutup karena letaknya paling awal. autoFocus React tidak berpengaruh di sini.
    ref.current?.querySelector<HTMLElement>('[data-focus], form input')?.focus()
    return () => { if (opener instanceof HTMLElement) opener.focus() }
  }, [])
  const tryClose = () => { if (dirty && !ask) setAsk(true); else onClose() }
  return (
    <dialog ref={ref} aria-labelledby="modal-title" onClose={(e) => { if (e.target === e.currentTarget) onClose() }}
      // React meneruskan event dari pop-up di dalam pop-up, jadi hanya event milik sendiri yang dipakai.
      onCancel={(e) => { if (e.target !== e.currentTarget) return; e.preventDefault(); tryClose() }}
      className={(narrow ? 'w-[min(440px,calc(100vw-24px))]' : 'w-[min(560px,calc(100vw-24px))]') + ' m-auto max-h-[92dvh] overflow-y-auto rounded-2xl border border-line bg-surface p-0 text-ink shadow-2xl'}>
      <div className="flex items-center justify-between border-b border-line py-2 pr-2 pl-5">
        <h2 id="modal-title" className="text-lg font-bold">{title}</h2>
        <button type="button" className="btn btn-plain size-11 p-0 md:size-9" aria-label="Tutup" onClick={tryClose}><X size={20} aria-hidden /></button>
      </div>
      {ask && (
        <div role="alert" className="flex flex-wrap items-center gap-2 bg-brick-wash px-5 py-2.5">
          <p className="grow">Isian belum disimpan.</p>
          <button type="button" className="btn" onClick={() => setAsk(false)}>Lanjut isi</button>
          <button type="button" className="btn btn-danger" onClick={onClose}>Buang</button>
        </div>
      )}
      <div className="p-5">{children}</div>
    </dialog>
  )
}

export const FormError = ({ text }: { text: string }) =>
  text ? <p role="alert" className="rounded-lg bg-brick-wash px-3 py-2 text-brick">{text}</p> : null
