// Semua tanggal berbentuk 'YYYY-MM-DD' dan dihitung di UTC supaya tidak bergeser karena zona waktu.
const DAY = 86_400_000
const toMs = (d: string) => Date.parse(d + 'T00:00:00Z')
const fromMs = (ms: number) => new Date(ms).toISOString().slice(0, 10)

export function isDate(v: unknown): v is string {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false
  const ms = toMs(v)
  return !Number.isNaN(ms) && fromMs(ms) === v
}

export const addDays = (d: string, n: number) => fromMs(toMs(d) + n * DAY)
export const diffDays = (a: string, b: string) => Math.round((toMs(a) - toMs(b)) / DAY)
/** 0 = Minggu ... 6 = Sabtu */
export const weekday = (d: string) => new Date(toMs(d)).getUTCDay()
export const weekStart = (d: string) => addDays(d, -((weekday(d) + 6) % 7))

export function makeDate(y: number, m: number, d: number): string | null {
  const s = `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`
  return isDate(s) ? s : null
}

export function todayIn(timeZone: string, now = new Date()): string {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' })
      .formatToParts(now)
      .map((x) => [x.type, x.value]),
  )
  return `${p.year}-${p.month}-${p.day}`
}
