import * as Popover from '@radix-ui/react-popover'
import * as S from '@radix-ui/react-select'
import { CalendarBlank, CaretDown, CaretLeft, CaretRight, CaretUp, Check, MagnifyingGlass, Plus, X, type Icon } from '@phosphor-icons/react'
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { DayPicker } from 'react-day-picker'
import { id as localeId } from 'react-day-picker/locale/id'
import { addDays } from '../../../shared/dates.ts'
import { shortYear, useApp } from '../lib.tsx'

export interface Option { value: string; label: string; /** Sebutan pendek saat terpilih. */ short?: string; icon?: ReactNode }
export interface OptionGroup { label: string; options: Option[] }

/** Lapisan harus berada di dalam <dialog> yang terbuka, karena dialog bawaan selalu paling atas. */
function useHost() {
  const [host, setHost] = useState<HTMLElement | undefined>()
  return [host, (el: HTMLElement | null) => { if (el) setHost(el.closest('dialog') ?? undefined) }] as const
}

// Radix melarang nilai kosong untuk pilihan, padahal "tidak ada" adalah pilihan yang sah di sini.
const EMPTY = '__kosong'
const LAYER = 'lapis z-50 rounded-xl border border-line bg-surface text-ink shadow-xl'

/** Tampilan pilihan yang dipakai sebagai filter: berwarna saat terpakai. */
export const filterField = (on: string, width: string) => `field ${width} ${on ? 'border-brand! bg-brand/10! font-semibold text-brand!' : ''}`

export function Select({ id, value, onChange, options, className = 'field', disabled, required, placeholder, label }: {
  /** Nama untuk pembaca layar kalau tidak ada label yang terlihat. */
  label?: string
  id: string; value: string; onChange: (v: string) => void; options: (Option | OptionGroup)[]
  className?: string; placeholder?: string; disabled?: boolean; required?: boolean
}) {
  const [host, ref] = useHost()
  const item = (o: Option) => (
    <S.Item key={o.value} value={o.value || EMPTY}
      className="relative flex min-h-11 cursor-pointer items-center gap-2 rounded-lg py-1.5 pr-9 pl-2.5 wrap-anywhere outline-none select-none data-highlighted:bg-sunk data-[state=checked]:font-semibold data-[state=checked]:text-brand md:min-h-9">
      {o.icon && <span aria-hidden className="shrink-0 text-soft">{o.icon}</span>}
      <S.ItemText>{o.label}</S.ItemText>
      <S.ItemIndicator className="absolute right-2.5"><Check size={16} weight="bold" aria-hidden /></S.ItemIndicator>
    </S.Item>
  )
  const chosen = options.flatMap((o) => ('options' in o ? o.options : o)).find((o) => o.value === value)
  return (
    <S.Root value={value || EMPTY} onValueChange={(v) => onChange(v === EMPTY ? '' : v)} disabled={disabled}>
      <S.Trigger id={id} ref={ref} aria-label={label && `${label}: ${chosen?.label ?? placeholder}`} aria-required={required} className={className + ' group flex items-center gap-2 text-left data-[state=open]:border-brand'}>
        {chosen?.icon && <span aria-hidden className="shrink-0 text-soft">{chosen.icon}</span>}
        <span className="min-w-0 grow truncate"><S.Value>{chosen?.short ?? chosen?.label ?? <span className="text-soft">{placeholder}</span>}</S.Value></span>
        <S.Icon asChild><CaretDown size={16} aria-hidden className="shrink-0 opacity-70 group-data-[state=open]:rotate-180" /></S.Icon>
      </S.Trigger>
      <S.Portal container={host}>
        <S.Content position="popper" sideOffset={6} collisionPadding={8}
          className={LAYER + ' max-h-[min(22rem,var(--radix-select-content-available-height))] max-w-[calc(100vw-16px)] min-w-[var(--radix-select-trigger-width)] overflow-hidden'}>
          <S.ScrollUpButton className="grid h-6 place-items-center text-soft"><CaretUp size={14} aria-hidden /></S.ScrollUpButton>
          <S.Viewport className="p-1.5">
            {options.map((o) => 'options' in o
              ? <S.Group key={o.label} className="mt-1 border-t border-line pt-1 first:mt-0 first:border-t-0 first:pt-0"><S.Label className="px-2.5 py-1 text-sm text-soft">{o.label}</S.Label>{o.options.map(item)}</S.Group>
              : item(o))}
          </S.Viewport>
          <S.ScrollDownButton className="grid h-6 place-items-center text-soft"><CaretDown size={14} aria-hidden /></S.ScrollDownButton>
        </S.Content>
      </S.Portal>
    </S.Root>
  )
}

/** Seperti Select, dengan kotak cari di atasnya. Untuk daftar yang bisa panjang. */
export function SearchSelect({ id, value, onChange, options, className = 'field', required, placeholder, search }: {
  id: string; value: string; onChange: (v: string) => void; options: (Option | OptionGroup)[]
  className?: string; placeholder?: string; required?: boolean; search: string
}) {
  const [open, setOpen] = useState(false)
  const [host, ref] = useHost()
  const [text, setText] = useState('')
  const [at, setAt] = useState(0)
  const list = useRef<HTMLDivElement>(null)
  const groups: OptionGroup[] = options.map((o) => ('options' in o ? o : { label: '', options: [o] }))
  const chosen = groups.flatMap((g) => g.options).find((o) => o.value === value)
  // Tiap kata dicari di nama dan kelompoknya, jadi "client c stok" juga ketemu.
  const words = text.toLowerCase().split(/\s+/).filter(Boolean)
  const found = groups.map((g) => ({ ...g, options: g.options.filter((o) => words.every((w) => `${g.label} ${o.label}`.toLowerCase().includes(w))) })).filter((g) => g.options.length)
  const flat = found.flatMap((g) => g.options)
  const reach = (i: number) => document.getElementById(`${id}-o${i}`)?.scrollIntoView({ block: 'nearest' })
  const move = (i: number) => { const n = Math.max(0, Math.min(flat.length - 1, i)); setAt(n); reach(n) }
  const toggle = (o: boolean) => {
    setOpen(o)
    if (o) { setText(''); setAt(Math.max(0, groups.flatMap((g) => g.options).findIndex((x) => x.value === value))) }
  }
  const pick = (o?: Option) => { if (!o) return; setOpen(false); if (o.value !== value) onChange(o.value) }
  let n = -1
  return (
    <Popover.Root open={open} onOpenChange={toggle}>
      <Popover.Trigger id={id} ref={ref} aria-describedby={`${id}-nilai`} className={className + ' group flex items-center gap-2 text-left data-[state=open]:border-brand'}>
        {chosen?.icon && <span aria-hidden className="shrink-0 text-soft">{chosen.icon}</span>}
        <span id={`${id}-nilai`} className={'min-w-0 grow truncate ' + (chosen ? '' : 'text-soft')}>{chosen?.label ?? placeholder}</span>
        {required && <span className="sr-only">wajib diisi</span>}
        <CaretDown size={16} aria-hidden className="shrink-0 opacity-70 group-data-[state=open]:rotate-180" />
      </Popover.Trigger>
      <Popover.Portal container={host}>
        <Popover.Content align="start" sideOffset={6} collisionPadding={8} aria-label={search}
          className={LAYER + ' flex max-h-[min(24rem,var(--radix-popover-content-available-height))] w-[max(var(--radix-popover-trigger-width),17rem)] max-w-[calc(100vw-16px)] flex-col overflow-hidden outline-none'}
          onOpenAutoFocus={(e) => {
            // Di layar sentuh papan ketik baru muncul kalau kotaknya disentuh, supaya tidak menutup daftar.
            if (matchMedia('(pointer: coarse)').matches) { e.preventDefault(); list.current?.focus() }
          }}>
          <div className="flex items-center gap-2 border-b border-line px-3 text-soft">
            <MagnifyingGlass size={17} aria-hidden className="shrink-0" />
            <input role="combobox" aria-label={search} aria-expanded aria-controls={`${id}-daftar`} aria-autocomplete="list" aria-activedescendant={flat[at] && `${id}-o${at}`} autoComplete="off"
              className="min-h-11 w-full min-w-0 bg-transparent text-base text-ink outline-none md:min-h-10 md:text-[15px]" placeholder={search} value={text}
              onChange={(e) => { setText(e.target.value); setAt(0); list.current?.scrollTo(0, 0) }}
              onKeyDown={(e) => {
                if (e.key === 'ArrowDown') { e.preventDefault(); move(at + 1) }
                if (e.key === 'ArrowUp') { e.preventDefault(); move(at - 1) }
                if (e.key === 'Enter') { e.preventDefault(); pick(flat[at]) }
              }} />
          </div>
          <div ref={list} id={`${id}-daftar`} role="listbox" aria-label={placeholder} tabIndex={-1} className="min-h-0 overflow-y-auto p-1.5 outline-none">
            <Reach onShow={() => reach(at)} />
            {found.map((g, i) => (
              <div key={g.label || i} role="group" aria-label={g.label || undefined} className="mt-1 border-t border-line pt-1 first-of-type:mt-0 first-of-type:border-t-0 first-of-type:pt-0">
                {g.label && <div aria-hidden className="px-2.5 py-1 text-sm text-soft">{g.label}</div>}
                {g.options.map((o) => {
                  const me = ++n
                  return (
                    <div key={o.value} id={`${id}-o${me}`} role="option" aria-selected={o.value === value} onClick={() => pick(o)} onMouseMove={() => { if (at !== me) setAt(me) }}
                      className={'flex min-h-11 cursor-pointer items-center gap-2 rounded-lg px-2.5 py-1.5 select-none md:min-h-9 ' + (at === me ? 'bg-sunk ' : '') + (o.value === value ? 'font-semibold text-brand' : '')}>
                      {o.icon && <span aria-hidden className="shrink-0 text-soft">{o.icon}</span>}
                      <span className="min-w-0 grow wrap-anywhere">{o.label}</span>
                      {o.value === value && <Check size={16} weight="bold" aria-hidden className="shrink-0" />}
                    </div>
                  )
                })}
              </div>
            ))}
          </div>
          {!flat.length && <p role="status" className="px-4 pb-4 text-soft">Tidak ada yang cocok dengan "{text}".</p>}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  )
}

/** Menggulir ke pilihan yang sedang dipakai begitu daftarnya muncul. */
function Reach({ onShow }: { onShow: () => void }) {
  useLayoutEffect(onShow, [])
  return null
}

const toDate = (d: string) => new Date(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8))
const toText = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
const NAV = 'grid size-11 place-items-center rounded-lg text-soft hover:bg-sunk hover:text-ink active:bg-line md:size-9'

export function DatePicker({ id, value, onChange, className = 'field', clearable = true, required, min }: {
  id: string; value: string; onChange: (v: string) => void; className?: string; clearable?: boolean; required?: boolean; min?: string
}) {
  const { boot } = useApp()
  const [open, setOpen] = useState(false)
  const [host, ref] = useHost()
  const pick = (v: string) => { setOpen(false); if (v !== value) onChange(v) }
  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger id={id} ref={ref} aria-describedby={`${id}-nilai`} className={className + ' flex items-center gap-2 text-left data-[state=open]:border-brand'}>
        <CalendarBlank size={17} aria-hidden className="shrink-0 text-soft" />
        <span id={`${id}-nilai`} className={'min-w-0 grow truncate ' + (value ? '' : 'text-soft')}>{value ? shortYear(value) : 'Pilih tanggal'}</span>
        {required && <span className="sr-only">wajib diisi</span>}
      </Popover.Trigger>
      <Popover.Portal container={host}>
        <Popover.Content align="start" sideOffset={6} collisionPadding={8} aria-label="Kalender" className={LAYER + ' max-h-[var(--radix-popover-content-available-height)] overflow-y-auto p-3 outline-none'}>
          <DayPicker mode="single" required locale={localeId} autoFocus today={toDate(boot.today)}
            selected={value ? toDate(value) : undefined} defaultMonth={toDate(value || boot.today)} disabled={min ? { before: toDate(min) } : undefined}
            onSelect={(d) => pick(toText(d))} showOutsideDays fixedWeeks
            components={{ Chevron: ({ orientation }) => orientation === 'left' ? <CaretLeft size={18} aria-hidden /> : <CaretRight size={18} aria-hidden /> }}
            classNames={{
              months: 'relative', month_caption: 'flex h-11 items-center px-2 font-semibold first-letter:uppercase md:h-9', nav: 'absolute top-0 right-0 flex',
              button_previous: NAV, button_next: NAV, month_grid: 'mt-1 border-collapse',
              weekday: 'h-8 w-10 text-sm font-medium text-soft', day: 'p-0 text-center',
              day_button: 'grid size-10 place-items-center rounded-lg tabular-nums hover:bg-sunk active:bg-line disabled:opacity-40',
              today: '[&>button]:font-bold [&>button]:text-brand',
              selected: '[&>button]:bg-brand! [&>button]:text-on-brand!', outside: '[&>button]:text-soft',
            }} />
          <div className="mt-2 flex flex-wrap gap-2 border-t border-line pt-2.5">
            <button type="button" className="btn" onClick={() => pick(boot.today)}>Hari ini</button>
            <button type="button" className="btn" onClick={() => pick(addDays(boot.today, 1))}>Besok</button>
            {clearable && value && <button type="button" className="btn btn-plain ml-auto" onClick={() => pick('')}>Kosongkan</button>}
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  )
}

export interface RangePreset { key: string; label: string; from: string; to: string }

/**
 * Rentang tanggal: pilihan cepat di samping, kalender dua bulan di layar lebar.
 * Klik pertama memilih awal, klik kedua akhir. Tanggal kosong berarti tanpa batas.
 */
export function DateRange({ id, label, from, to, presets, onChange }: {
  id: string; label: string; from: string; to: string; presets: RangePreset[]; onChange: (r: { key: string; from: string; to: string }) => void
}) {
  const { boot } = useApp()
  const [open, setOpen] = useState(false)
  const [draft, setDraft] = useState<{ from?: Date; to?: Date }>({})
  const [two, setTwo] = useState(true)
  const preset = presets.find((p) => p.from === from && p.to === to)
  const text = preset ? preset.label : from && to ? `${shortYear(from)} sampai ${shortYear(to)}` : from ? `Sejak ${shortYear(from)}` : to ? `Sampai ${shortYear(to)}` : 'Semua waktu'
  const apply = (r: { key: string; from: string; to: string }) => { setOpen(false); onChange(r) }
  const show = (o: boolean) => {
    if (o) { setDraft({ from: from ? toDate(from) : undefined, to: to ? toDate(to) : undefined }); setTwo(window.innerWidth >= 768) }
    setOpen(o)
  }
  // Ruang bawah 76px supaya tombol Terapkan tidak tertutup menu bawah di HP.
  return (
    <Popover.Root open={open} onOpenChange={show}>
      <Popover.Trigger id={id} aria-label={`${label}: ${text}`} className={filterField(preset?.key === presets[0]?.key ? '' : 'on', 'sm:w-auto!') + ' flex items-center gap-2 text-left data-[state=open]:border-brand'}>
        <CalendarBlank size={17} aria-hidden className="shrink-0" />
        <span className="min-w-0 grow truncate">{text}</span>
        <CaretDown size={14} aria-hidden className="shrink-0 text-soft" />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content align="start" sideOffset={6} collisionPadding={{ top: 8, left: 8, right: 8, bottom: 76 }} aria-label={label} className={LAYER + ' max-h-[var(--radix-popover-content-available-height)] max-w-[calc(100vw-16px)] overflow-y-auto p-3 outline-none'}>
          <div className="flex flex-col gap-3 sm:flex-row">
            <ul className="flex flex-wrap gap-1 border-line sm:w-40 sm:flex-col sm:flex-nowrap sm:border-r sm:pr-3">
              {presets.map((p) => (
                <li key={p.key}>
                  <button type="button" aria-pressed={p === preset} onClick={() => apply(p)}
                    className="min-h-11 w-full rounded-lg px-3 text-left whitespace-nowrap hover:bg-sunk active:bg-line aria-pressed:bg-brand/10 aria-pressed:font-semibold aria-pressed:text-brand md:min-h-9">{p.label}</button>
                </li>
              ))}
            </ul>
            <div>
              <DayPicker mode="range" locale={localeId} autoFocus numberOfMonths={two ? 2 : 1} today={toDate(boot.today)} disabled={{ after: toDate(boot.today) }}
                selected={draft.from ? { from: draft.from, to: draft.to } : undefined} defaultMonth={addMonths(draft.to ?? draft.from ?? toDate(boot.today), two ? -1 : 0)}
                onSelect={(r) => setDraft({ from: r?.from, to: r?.to })} showOutsideDays={!two} fixedWeeks={two}
                components={{ Chevron: ({ orientation }) => orientation === 'left' ? <CaretLeft size={18} aria-hidden /> : <CaretRight size={18} aria-hidden /> }}
                classNames={{
                  months: 'relative flex gap-6', month_caption: 'flex h-11 items-center px-2 font-semibold first-letter:uppercase md:h-9', nav: 'absolute top-0 right-0 z-10 flex',
                  button_previous: NAV, button_next: NAV, month_grid: 'mt-1 border-collapse',
                  weekday: 'h-8 w-10 text-sm font-medium text-soft', day: 'p-0 text-center',
                  day_button: 'grid size-10 place-items-center rounded-lg tabular-nums hover:bg-sunk active:bg-line disabled:opacity-40',
                  today: '[&>button]:font-bold [&>button]:text-brand',
                  range_middle: 'bg-brand/12 [&>button]:rounded-none', range_start: 'bg-brand/12 rounded-l-lg [&>button]:bg-brand! [&>button]:text-on-brand!',
                  range_end: 'bg-brand/12 rounded-r-lg [&>button]:bg-brand! [&>button]:text-on-brand!',
                  outside: '[&>button]:text-soft',
                }} />
              <div className="mt-2 flex flex-wrap items-center gap-2 border-t border-line pt-2.5">
                <span aria-live="polite" className="grow text-sm text-soft">{draft.from ? `${shortYear(toText(draft.from))} sampai ${draft.to ? shortYear(toText(draft.to)) : '...'}` : 'Pilih tanggal awal'}</span>
                <button type="button" className="btn btn-main" disabled={!draft.from}
                  onClick={() => draft.from && apply({ key: 'pilih', from: toText(draft.from), to: toText(draft.to ?? draft.from) })}>Terapkan</button>
              </div>
            </div>
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  )
}

const addMonths = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth() + n, 1)

/**
 * Label sebagai chip. Enter, koma, atau pindah isian menambahkan yang sedang diketik.
 * Dengan `onDraft`, form yang menyimpan sisa ketikan. Chip baru tidak dibuat saat tombol ditekan,
 * karena tata letak yang bergeser membuat kliknya meleset.
 */
export function LabelInput({ id, value, onChange, onDraft }: { id: string; value: string[]; onChange: (v: string[]) => void; onDraft?: (text: string) => void }) {
  const { boot } = useApp()
  const [text, set] = useState('')
  const setText = (v: string) => { set(v); onDraft?.(v) }
  const has = (l: string) => value.some((x) => x.toLowerCase() === l.toLowerCase())
  const add = (raw: string) => {
    const fresh = [...new Set(raw.split(',').map((s) => s.trim()).filter(Boolean))].filter((l) => !has(l))
    setText('')
    if (fresh.length) onChange([...value, ...fresh])
  }
  const rest = boot.labels.filter((l) => !has(l) && l.toLowerCase().includes(text.trim().toLowerCase())).slice(0, 6)
  return (
    <>
      <div className="field flex flex-wrap items-center gap-1.5 px-2! focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-brand">
        {value.map((l) => (
          <span key={l} className="inline-flex items-center rounded-md bg-sunk pl-2 text-sm font-medium text-brand">
            <span className="wrap-anywhere">{l}</span>
            <button type="button" className="grid size-8 place-items-center rounded-md hover:bg-line md:size-6" aria-label={`Hapus label ${l}`} onClick={() => onChange(value.filter((x) => x !== l))}><X size={13} weight="bold" aria-hidden /></button>
          </span>
        ))}
        <input id={id} className="min-h-7 min-w-24 flex-1 bg-transparent px-1 outline-none" autoComplete="off" maxLength={40} value={text} placeholder={value.length ? '' : 'Ketik, lalu Enter'}
          onChange={(e) => (e.target.value.includes(',') ? add(e.target.value) : setText(e.target.value))} onBlur={(e) => { if (!(onDraft && e.relatedTarget instanceof HTMLButtonElement)) add(text) }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && text.trim()) { e.preventDefault(); add(text) }
            if (e.key === 'Backspace' && !text && value.length) onChange(value.slice(0, -1))
          }} />
      </div>
      {rest.length > 0 && (
        <div className="mt-1.5 flex flex-wrap gap-1.5">
          {/* Cegah blur, supaya potongan kata yang diketik tidak ikut jadi label. */}
          {rest.map((l) => (
            <button key={l} type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => { setText(''); onChange([...value, l]) }}
              className="inline-flex min-h-11 items-center gap-1 rounded-md border border-line px-2.5 text-sm text-soft hover:border-edge hover:text-ink active:bg-line md:min-h-7 md:px-2"><Plus size={12} aria-hidden /> {l}</button>
          ))}
        </div>
      )}
    </>
  )
}

export const icon = (I: Icon, weight: 'regular' | 'fill' = 'regular') => <I size={17} weight={weight} />
