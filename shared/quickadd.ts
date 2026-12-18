import { addDays, makeDate, weekday } from './dates.ts'

export interface QuickAdd {
  title: string
  project: { id: number; name: string } | null
  unknownProject: string | null
  due_date: string | null
  priority: 1 | 2 | 3
}

const slug = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')
const DAYS: Record<string, number> = {
  minggu: 0, senin: 1, selasa: 2, rabu: 3, kamis: 4, jumat: 5, "jum'at": 5, sabtu: 6,
}
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'mei', 'jun', 'jul', 'agu', 'sep', 'okt', 'nov', 'des']
const MONTH_NAMES = ['januari', 'februari', 'maret', 'april', 'mei', 'juni', 'juli', 'agustus', 'september', 'oktober', 'november', 'desember']

function dayMonth(d: number, m: number, y: number | null, today: string) {
  if (y) return makeDate(y, m, d)
  const year = Number(today.slice(0, 4))
  const now = makeDate(year, m, d)
  return now && now >= today ? now : makeDate(year + 1, m, d)
}

/** Membaca tanggal di akhir kalimat. Kata tanggal di tengah judul dibiarkan. */
function trailingDate(words: string[], today: string): { date: string; used: number } | null {
  const last = words.at(-1)?.toLowerCase()
  if (!last) return null
  const prev = words.at(-2)?.toLowerCase()
  if (last === 'ini' && prev === 'hari') return { date: today, used: 2 }
  if (last === 'besok') return { date: addDays(today, 1), used: 1 }
  if (last === 'lusa') return { date: addDays(today, 2), used: 1 }
  if (Object.hasOwn(DAYS, last)) {
    const ahead = (DAYS[last]! - weekday(today) + 7) % 7 || 7
    return { date: addDays(today, ahead), used: 1 }
  }
  let m = last.match(/^(\d{4})-(\d{2})-(\d{2})$/)
  if (m) {
    const date = makeDate(+m[1]!, +m[2]!, +m[3]!)
    return date ? { date, used: 1 } : null
  }
  m = last.match(/^(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?$/)
  if (m) {
    const date = dayMonth(+m[1]!, +m[2]!, m[3] ? +m[3] : null, today)
    return date ? { date, used: 1 } : null
  }
  // "20 des" atau "20 desember 2027"
  const hasYear = /^\d{4}$/.test(last) && words.length >= 3
  const month = hasYear ? prev! : last
  const day = words.at(hasYear ? -3 : -2)
  const mi = Math.max(MONTHS.indexOf(month), MONTH_NAMES.indexOf(month))
  if (mi >= 0 && day && /^\d{1,2}$/.test(day)) {
    const date = dayMonth(+day, mi + 1, hasYear ? +last : null, today)
    return date ? { date, used: hasYear ? 3 : 2 } : null
  }
  return null
}

export function parseQuickAdd(
  input: string, today: string, projects: { id: number; name: string }[],
): QuickAdd {
  const out: QuickAdd = { title: '', project: null, unknownProject: null, due_date: null, priority: 2 }
  let words: string[] = []
  for (const w of input.trim().split(/\s+/).filter(Boolean)) {
    if (/^![123]$/.test(w)) { out.priority = Number(w[1]) as 1 | 2 | 3; continue }
    if (/^#./.test(w) && !out.project) {
      const q = slug(w)
      const exact = projects.filter((p) => slug(p.name) === q)
      const starts = projects.filter((p) => slug(p.name).startsWith(q))
      const hit = exact.length === 1 ? exact[0] : starts.length === 1 ? starts[0] : null
      if (q && hit) { out.project = { id: hit.id, name: hit.name }; continue }
      out.unknownProject = w
    }
    words.push(w)
  }
  const found = trailingDate(words, today)
  // Kalau seluruh judul hanya berupa tanggal, anggap itu judulnya.
  if (found && found.used < words.length) {
    out.due_date = found.date
    words = words.slice(0, -found.used)
  }
  out.title = words.join(' ')
  return out
}
