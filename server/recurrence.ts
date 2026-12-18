import { addDays, makeDate } from '../shared/dates.ts'
import type { Repeat } from '../shared/types.ts'

/**
 * Deadline berikutnya setelah `due`, dimajukan sampai melewati hari ini.
 * `day` menyimpan tanggal asli, jadi 31 Jan -> 28 Feb -> 31 Mar.
 */
export function nextDue(due: string, rule: Repeat, day: number, today: string): string {
  if (rule !== 'monthly') {
    const step = rule === 'daily' ? 1 : 7
    let d = addDays(due, step)
    while (d <= today) d = addDays(d, step)
    return d
  }
  let y = Number(due.slice(0, 4))
  let m = Number(due.slice(5, 7))
  for (;;) {
    if (++m > 12) { m = 1; y++ }
    let dd = day
    let d = makeDate(y, m, dd)
    while (!d) d = makeDate(y, m, --dd)
    if (d > today) return d
  }
}
