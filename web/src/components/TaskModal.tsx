import { CaretDown, CaretRight } from '@phosphor-icons/react'
import { useState } from 'react'
import { addDays, weekday } from '../../../shared/dates.ts'
import { parseQuickAdd } from '../../../shared/quickadd.ts'
import type { TaskDetail } from '../../../shared/types.ts'
import { api, fullDate, PRIORITY, useApp, useSubmit, type Draft } from '../lib.tsx'
import { Field, ProjectSelect } from './Fields.tsx'
import { DatePicker, LabelInput, Select } from './Inputs.tsx'
import { FormError, Modal } from './Modal.tsx'
import { REPEAT_OPTIONS } from './options.tsx'

export function TaskModal({ draft, onClose }: { draft: Draft; onClose: () => void }) {
  const { boot, notify, open } = useApp()
  const { today } = boot
  const { busy, error, submit } = useSubmit()
  const [title, setTitle] = useState('')
  // undefined berarti belum dipilih manual, jadi mengikuti kode di judul.
  const [project, setProject] = useState<number | null | undefined>()
  const [due, setDue] = useState<string | undefined>()
  const [priority, setPriority] = useState<number | undefined>()
  const [more, setMore] = useState(false)
  const [repeat, setRepeat] = useState('')
  const [labels, setLabels] = useState<string[]>([])
  const [labelDraft, setLabelDraft] = useState('')
  const [round, setRound] = useState(0)
  const [steps, setSteps] = useState('')
  const [notes, setNotes] = useState('')
  const [added, setAdded] = useState('')
  const [missing, setMissing] = useState(false)
  // Ditambah dari menu Task, yang hanya memuat task berproyek.
  const forBoard = !!draft.status

  const q = parseQuickAdd(title, today, boot.projects.filter((p) => !p.archived))
  const projectId = project !== undefined ? project : q.project?.id ?? draft.project_id ?? null
  const dueDate = due ?? q.due_date ?? draft.due_date ?? ''
  const prio = priority ?? q.priority
  const monday = addDays(today, ((8 - weekday(today)) % 7) || 7)

  async function save(again: boolean) {
    if (forBoard && !projectId) {
      setMissing(true)
      document.getElementById('t-project')?.focus()
      return
    }
    const made = await submit(() => api<TaskDetail>('POST', '/tasks', {
      title: q.title, project_id: projectId, due_date: dueDate || null, priority: prio,
      status: draft.status ?? 'todo',
      repeat_rule: dueDate && repeat ? repeat : null, notes, labels: [...labels, labelDraft.trim()].filter(Boolean),
      subtasks: steps.split('\n').map((s) => s.trim()).filter(Boolean),
    }))
    if (!made) return
    if (!again) {
      onClose()
      notify(`"${made.title}" tersimpan`, () => open(made.id), 'Buka')
      return
    }
    setAdded(q.title)
    setTitle(''); setDue(undefined); setPriority(undefined); setRepeat(''); setLabels([]); setLabelDraft(''); setRound(round + 1); setSteps(''); setNotes('')
    document.getElementById('t-title')?.focus()
  }

  return (
    <Modal title="Tambah task" dirty={!!(title + notes + steps).trim() || labels.length > 0} onClose={onClose}>
      <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); save(false) }}>
        {added && <p role="status" className="rounded-lg bg-sunk px-3 py-2">"{added}" tersimpan. Isi task berikutnya.</p>}
        <Field id="t-title" label="Judul" required hint={
          q.unknownProject ? <span className="text-brick">{q.unknownProject} tidak cocok dengan satu proyek. Pilih dari daftar di bawah.</span>
            : q.title && q.title !== title.trim() ? <>Disimpan sebagai "{q.title}"</>
            : <>Bisa sekalian diketik di judul: #proyek, besok, !1</>}>
          <input id="t-title" className="field text-lg! font-medium" required maxLength={300} autoComplete="off" value={title}
            onChange={(e) => { setTitle(e.target.value); setAdded('') }} placeholder="Kirim desain #proyek besok !1" />
        </Field>

        <Field id="t-project" label="Proyek" required={forBoard} hint={projectId ? null : missing ? <span role="alert" className="text-brick">Pilih proyek dulu. Menu Task hanya memuat task yang punya proyek.</span> : !forBoard && 'Tanpa proyek, task menunggu di Usulan dan belum masuk menu Task'}><ProjectSelect id="t-project" optional={!forBoard} value={projectId} onChange={setProject} /></Field>

        <Field id="t-due" label="Deadline" required={!!dueDate && !!repeat} hint={dueDate && fullDate(dueDate)}>
          <div className="flex flex-wrap gap-2">
            <DatePicker id="t-due" className="field sm:w-auto! sm:grow" required={!!repeat} value={dueDate} onChange={setDue} />
            {[['Hari ini', today], ['Besok', addDays(today, 1)], ['Senin', monday]].map(([name, d]) => (
              <button key={name} type="button" className="btn" aria-pressed={dueDate === d} onClick={() => setDue(dueDate === d ? '' : d)}>{name}</button>
            ))}
          </div>
        </Field>

        <div className="flex flex-wrap items-end justify-between gap-4">
          <fieldset>
            <legend className="field-label">Prioritas</legend>
            <div className="flex gap-2">
              {Object.entries(PRIORITY).map(([k, v]) => (
                <button key={k} type="button" className="btn" aria-pressed={prio === Number(k)} onClick={() => setPriority(Number(k))}>{v}</button>
              ))}
            </div>
          </fieldset>
        </div>

        <button type="button" className="btn btn-plain -ml-2 justify-self-start" aria-expanded={more} onClick={() => setMore(!more)}>
          {more ? <CaretDown size={16} aria-hidden /> : <CaretRight size={16} aria-hidden />} Catatan, langkah, label, pengulangan
        </button>
        {more && (
          <div className="grid gap-4 sm:grid-cols-2">
            <Field id="t-steps" label="Langkah" hint="Satu langkah per baris" className="sm:col-span-2">
              <textarea id="t-steps" rows={3} className="field" value={steps} onChange={(e) => setSteps(e.target.value)} />
            </Field>
            <Field id="t-notes" label="Catatan" className="sm:col-span-2">
              <textarea id="t-notes" rows={3} className="field" maxLength={20000} value={notes} onChange={(e) => setNotes(e.target.value)} />
            </Field>
            <Field id="t-labels" label="Label"><LabelInput key={round} id="t-labels" onDraft={setLabelDraft} value={labels} onChange={setLabels} /></Field>
            <Field id="t-repeat" label="Ulangi" hint={!dueDate && 'Isi deadline dulu'}>
              <Select id="t-repeat" disabled={!dueDate} value={dueDate ? repeat : ''} options={REPEAT_OPTIONS} onChange={setRepeat} />
            </Field>
          </div>
        )}

        <FormError text={error} />
        <div className="flex flex-wrap justify-end gap-2 border-t border-line pt-4">
          <button type="button" className="btn" disabled={busy || !q.title} onClick={() => save(true)}>Simpan dan tambah lagi</button>
          <button className="btn btn-main" disabled={busy || !q.title}>Simpan task</button>
        </div>
      </form>
    </Modal>
  )
}
