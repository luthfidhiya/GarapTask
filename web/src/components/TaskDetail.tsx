import { ArrowCounterClockwise, ArrowRight, ArrowSquareOut, Check, Timer, Trash, Warning, X } from '@phosphor-icons/react'
import { useEffect, useRef, useState } from 'react'
import type { Status, Subtask, TaskDetail as Detail, TaskEvent } from '../../../shared/types.ts'
import { api, duration, Link, Linkified, moment, plainDate, shortDate, STATUS, useApp } from '../lib.tsx'
import { Field, ProjectSelect, SaveField } from './Fields.tsx'
import { DatePicker, LabelInput, Select } from './Inputs.tsx'
import { Modal } from './Modal.tsx'
import { PanelEdge } from './PanelEdge.tsx'
import { PRIORITY_OPTIONS, REPEAT_OPTIONS, STATUS_OPTIONS } from './options.tsx'

/** Isi task yang ikut hilang, supaya jelas sebelum dihapus. */

/** Perjalanan status task, dari yang paling awal. Tiap masa Doing diberi lamanya. */
function History({ events }: { events: TaskEvent[] }) {
  if (!events.length) return null
  const now = Date.now()
  return (
    <section className="mt-7" aria-labelledby="d-history">
      <h2 id="d-history" className="mb-2 font-semibold">Riwayat status</h2>
      <ol className="grid gap-3 border-l-2 border-line pl-4">
        {events.map((e, i) => {
          const end = events[i + 1]?.at
          return (
            <li key={i} className="grid gap-0.5">
              <span className="flex flex-wrap items-center gap-1.5">
                {e.kind === 'created' ? <span className="font-medium">Dibuat sebagai {STATUS[e.to_status]}</span>
                  : e.kind === 'since' ? <span className="font-medium">Sudah {STATUS[e.to_status]} saat riwayat mulai dicatat</span>
                  : <><span className="text-soft">{e.from_status ? STATUS[e.from_status] : '?'}</span><ArrowRight size={14} aria-label="ke" /><span className="font-medium">{STATUS[e.to_status]}</span></>}
              </span>
              <span className="text-sm text-soft">
                {moment(e.at)}
                {e.to_status === 'doing' && <> · Doing {end ? `selama ${duration(end - e.at)}` : `${duration(now - e.at)} sampai sekarang`}</>}
              </span>
            </li>
          )
        })}
      </ol>
    </section>
  )
}

export function TaskDetail({ id, leaving, onClose }: { id: number; leaving?: boolean; onClose: () => void }) {
  const { run: runApp, version, open, report, notify } = useApp()
  const [t, setT] = useState<Detail | null>(null)
  const [step, setStep] = useState('')
  const panel = useRef<HTMLDivElement>(null)
  const [busy, setBusy] = useState(0)
  const [typing, setTyping] = useState<Record<string, boolean>>({})
  const [last, setLast] = useState<'' | 'ok' | 'gagal'>('')
  const run: typeof runApp = async (fn) => {
    setBusy((n) => n + 1)
    const r = await runApp(fn)
    setBusy((n) => n - 1)
    setLast(r === undefined ? 'gagal' : 'ok')
    return r
  }
  const dirty = (key: string) => (on: boolean) => setTyping((x) => (!!x[key] === on ? x : { ...x, [key]: on }))
  const saving = busy > 0 || Object.values(typing).some(Boolean)
  const gone = useRef(false)
  // Status tujuan yang menunggu kepastian, saat task selesai mau dibuka lagi.
  const [reopen, setReopen] = useState<Status | null>(null)
  useEffect(() => {
    const opener = document.activeElement
    panel.current?.focus()
    return () => { if (opener instanceof HTMLElement && opener.isConnected) opener.focus() }
  }, [])
  useEffect(() => {
    // Data dimuat ulang setelah menghapus, sebelum panel ini sempat tertutup.
    if (gone.current) return
    let live = true
    api<Detail>('GET', `/tasks/${id}`).then((d) => live && setT(d), (e) => { if (live) { report(e); open(null) } })
    return () => { live = false }
  }, [id, version])

  const save = (b: object) => run(() => api('PATCH', `/tasks/${id}`, b))
  // Hapus tanpa pop-up: task masuk Sampah dan bisa dikembalikan, langsung dari kabar bawah layar atau dari halaman Sampah.
  const remove = async () => {
    const title = t?.title ?? ''
    gone.current = true
    const r = await run(() => api<{ trash_id: number }>('DELETE', `/tasks/${id}`))
    if (!r) { gone.current = false; return }
    open(null)
    notify(`"${title}" dipindah ke Sampah`, () => runApp(async () => {
      const back = await api<{ id: number }>('POST', `/trash/${r.trash_id}/restore`, {})
      open(back.id)
    }))
  }
  // Langkah kecil dan sering dirapikan, jadi langsung dihapus dan bisa diurungkan.
  const removeStep = async (s: Subtask) => {
    if (!await run(() => api('DELETE', `/subtasks/${s.id}`))) return
    notify(`Langkah "${s.title}" dihapus`, () => run(async () => {
      const d = await api<Detail>('POST', `/tasks/${id}/subtasks`, { title: s.title })
      if (s.done) await api('PATCH', `/subtasks/${Math.max(...d.subtasks.map((x) => x.id))}`, { done: true })
    }))
  }

  return (
    <aside aria-label="Detail task"
      className={(leaving ? 'panel-keluar ' : 'panel-masuk ') + 'fixed inset-0 z-20 bg-surface sm:left-auto sm:w-[min(var(--panel),92vw)] sm:border-l sm:border-line sm:shadow-2xl xl:sticky xl:top-0 xl:z-0 xl:h-dvh xl:w-auto xl:shadow-none'}>
      <PanelEdge />
      <div ref={panel} tabIndex={-1} className="h-full overflow-y-auto px-5 pb-10 outline-none">
      <div className="sticky top-0 z-10 -mx-5 border-b border-line bg-surface px-5 pt-2.5 pb-1.5">
      <div className="flex items-center justify-between">
        {t && t.status === 'done' ? (
          <div className="flex items-center gap-3">
            <button type="button" className="btn" onClick={() => setReopen('todo')}><ArrowCounterClockwise size={18} aria-hidden /> Buka lagi</button>
            {t.completed_date && <span className="text-sm text-soft">Selesai {shortDate(t.completed_date)}</span>}
          </div>
        ) : <span className="font-medium">Detail task</span>}
        <div className="flex gap-1">
          {t && <button type="button" className="btn btn-plain size-11 p-0 hover:text-brick md:size-9" title="Pindahkan ke Sampah" aria-label={`Hapus task ${t.title}`} onClick={remove}><Trash size={18} aria-hidden /></button>}
          <button type="button" className="btn btn-plain size-11 p-0 md:size-9" aria-label="Tutup detail" title="Esc" onClick={onClose}><X size={20} aria-hidden /></button>
        </div>
      </div>
      <p role="status" className={'mt-1 flex items-center gap-1 text-sm ' + (!saving && last === 'gagal' ? 'font-semibold text-brick' : 'text-soft')}>
        <span key={saving ? 's' : last} className="memudar-cepat flex items-center gap-1">
          {saving ? 'Menyimpan...'
            : last === 'gagal' ? <><Warning size={15} aria-hidden /> Belum tersimpan. Ubah lagi untuk mencoba ulang.</>
            : last === 'ok' ? <><Check size={15} weight="bold" aria-hidden /> Tersimpan</>
            : 'Perubahan tersimpan otomatis'}
        </span>
      </p>
      </div>
      {!t ? <p role="status" className="mt-5 text-soft">Memuat task...</p> : <>
        {t.meeting_title && t.project_id && <p className="mt-4 text-sm text-soft">Dari meeting <Link href={`/proyek/${t.project_id}`} className="font-semibold text-brand hover:text-brand-deep">{t.meeting_title}</Link></p>}
        {t.worked_ms > 0 && (
          <p className={'mt-4 flex items-center gap-1.5 text-sm ' + (t.status === 'doing' ? 'font-semibold text-brand' : 'text-soft')}>
            <Timer size={16} aria-hidden /> Dikerjakan {duration(t.worked_ms)}{t.status === 'doing' && ', masih berjalan'}
          </p>
        )}
        <div className="mt-4 grid grid-cols-2 gap-x-3 gap-y-4">
          <Field id="d-title" label="Judul" required className="col-span-2">
            <SaveField auto onDirty={dirty('title')} id="d-title" required rows={2} className="field text-lg! font-semibold" value={t.title} maxLength={300} onSave={(title) => save({ title: title.replace(/\s+/g, ' ') })} />
          </Field>
          <Field id="d-status" label="Status">
            <Select id="d-status" value={t.status} options={STATUS_OPTIONS} onChange={(status) => { if (t.status === 'done') setReopen(status as Status); else save({ status }) }} />
          </Field>
          <Field id="d-prio" label="Prioritas">
            <Select id="d-prio" value={String(t.priority)} options={PRIORITY_OPTIONS} onChange={(v) => save({ priority: Number(v) })} />
          </Field>
          {t.status === 'waiting' && <>
            <Field id="d-who" label="Menunggu siapa"><SaveField auto onDirty={dirty('who')} id="d-who" value={t.waiting_for} maxLength={200} onSave={(waiting_for) => save({ waiting_for })} /></Field>
            <Field id="d-check" label="Tanggal cek"><DatePicker id="d-check" value={t.check_date ?? ''} onChange={(v) => save({ check_date: v || null })} /></Field>
          </>}
          <Field id="d-project" label="Proyek" className="col-span-2" hint={!t.project_id && 'Pilih proyek supaya masuk menu Task'}><ProjectSelect id="d-project" value={t.project_id} onChange={(project_id) => save({ project_id })} /></Field>
          <Field id="d-due" label="Deadline" required={!!t.repeat_rule} hint={t.repeat_rule && 'Perlu ada karena task ini berulang'}><DatePicker id="d-due" required={!!t.repeat_rule} clearable={!t.repeat_rule} value={t.due_date ?? ''} onChange={(v) => save({ due_date: v || null })} /></Field>
          <Field id="d-repeat" label="Ulangi" hint={!t.due_date && 'Isi deadline dulu'}>
            <Select id="d-repeat" value={t.repeat_rule ?? ''} disabled={!t.due_date} options={REPEAT_OPTIONS} onChange={(v) => save({ repeat_rule: v || null })} />
          </Field>
        </div>

        <h2 className="mt-7 mb-1 font-semibold">Langkah {t.sub_total > 0 && <span className="font-normal text-soft">{t.sub_done} dari {t.sub_total}</span>}</h2>
        <ul className="-ml-3">
          {t.subtasks.map((s) => (
            <li key={s.id} className="flex items-center">
              <label className="grid size-11 shrink-0 place-items-center md:size-9">
                <span className="sr-only">Selesai: {s.title}</span>
                <input type="checkbox" className="check" checked={!!s.done} onChange={() => run(() => api('PATCH', `/subtasks/${s.id}`, { done: !s.done }))} />
              </label>
              <SaveField value={s.title} aria-label={`Ubah langkah ${s.title}`} maxLength={300}
                className={'min-h-11 w-full min-w-0 rounded px-1 text-base hover:bg-sunk md:min-h-9 md:text-[15px] ' + (s.done ? 'text-soft line-through' : '')}
                onSave={(title) => title.trim() ? run(() => api('PATCH', `/subtasks/${s.id}`, { title })) : removeStep(s)} />
              <button type="button" className="btn btn-plain size-11 p-0 md:size-9" aria-label={`Hapus langkah ${s.title}`} onClick={() => removeStep(s)}><X size={16} aria-hidden /></button>
            </li>
          ))}
        </ul>
        <form className="mt-2" onSubmit={async (e) => {
          e.preventDefault()
          if (step.trim() && await run(() => api('POST', `/tasks/${id}/subtasks`, { title: step }))) setStep('')
        }}>
          <Field id="d-step" label="Langkah baru">
            <div className="flex gap-2">
              <input id="d-step" className="field" value={step} onChange={(e) => setStep(e.target.value)} maxLength={300} />
              <button className="btn" disabled={!step.trim()}>Tambah</button>
            </div>
          </Field>
        </form>

        <div className="mt-7 grid gap-4">
          <div>
            <Field id="d-notes" label="Catatan"><SaveField auto onDirty={dirty('notes')} id="d-notes" rows={5} value={t.notes} maxLength={20000} onSave={(notes) => save({ notes })} /></Field>
            <Linkified text={t.notes} />
          </div>
          <Field id="d-labels" label="Label"><LabelInput id="d-labels" value={t.labels} onChange={(labels) => save({ labels })} /></Field>
          <Field id="d-link" label="Link">
            <SaveField id="d-link" type="url" value={t.link} placeholder="https://" onSave={(link) => save({ link })} />
            {t.link && <a href={t.link} target="_blank" rel="noreferrer" className="mt-1 inline-flex min-h-11 items-center gap-1 text-brand md:min-h-8"><ArrowSquareOut size={16} aria-hidden /> Buka link</a>}
          </Field>
        </div>
        <History events={t.events} />
        {reopen && (
          <Modal narrow title="Buka lagi task ini?" onClose={() => setReopen(null)}>
            <p className="text-[17px] font-semibold wrap-anywhere">{t.title}</p>
            <p className="mt-1 text-soft">
              Task pindah ke {STATUS[reopen]} dan keluar dari Riwayat selesai. {t.completed_date && `Tanggal selesainya, ${plainDate(t.completed_date)}, ikut terhapus.`}
              {t.repeat_rule && ' Task berikutnya yang dibuat otomatis juga dibatalkan, kecuali sudah kamu ubah.'}
            </p>
            <div className="mt-5 flex flex-wrap justify-end gap-2">
              <button type="button" data-focus className="btn" onClick={() => setReopen(null)}>Batal</button>
              <button type="button" className="btn btn-main" onClick={() => { setReopen(null); save({ status: reopen }) }}><ArrowCounterClockwise size={18} aria-hidden /> Buka lagi</button>
            </div>
          </Modal>
        )}
      </>}
      </div>
    </aside>
  )
}
