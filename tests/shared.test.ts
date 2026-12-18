import { expect, test } from 'bun:test'
import { isDate, todayIn, weekStart } from '../shared/dates.ts'
import { parseQuickAdd } from '../shared/quickadd.ts'
import { nextDue } from '../server/recurrence.ts'

const today = '2026-12-17' // Kamis
const projects = [{ id: 1, name: 'Toko A' }, { id: 2, name: 'Toko B' }, { id: 3, name: 'Laporan' }]
const p = (s: string) => parseQuickAdd(s, today, projects)

test('tanggal', () => {
  expect(isDate('2026-02-30')).toBe(false)
  expect(weekStart('2026-12-20')).toBe('2026-12-14')
  expect(weekStart('2026-12-14')).toBe('2026-12-14')
  expect(todayIn('Asia/Jakarta', new Date('2026-12-16T17:30:00Z'))).toBe('2026-12-17')
})

test('tambah cepat: proyek, tanggal, prioritas', () => {
  expect(p('Kirim desain #tokoa besok !1')).toEqual({
    title: 'Kirim desain', project: { id: 1, name: 'Toko A' }, unknownProject: null, due_date: '2026-12-18', priority: 1,
  })
  expect(p('Rapat #lap senin')).toMatchObject({ title: 'Rapat', project: { id: 3 }, due_date: '2026-12-21' })
  expect(p('Rapat kamis').due_date).toBe('2026-12-24')
  expect(p('Bayar hosting 20 des').due_date).toBe('2026-12-20')
  expect(p('Bayar hosting 3/1').due_date).toBe('2027-01-03')
  expect(p('Bayar 5 januari 2028')).toMatchObject({ title: 'Bayar', due_date: '2028-01-05' })
  expect(p('Beres hari ini').due_date).toBe(today)
})

test('tambah cepat: yang tidak dikenali tetap di judul', () => {
  expect(p('Cek #toko')).toMatchObject({ title: 'Cek #toko', project: null, unknownProject: '#toko' })
  expect(p('Bahas rencana besok dengan klien')).toMatchObject({ title: 'Bahas rencana besok dengan klien', due_date: null })
  expect(p('Beli 31/2')).toMatchObject({ title: 'Beli 31/2', due_date: null })
  expect(p('besok')).toMatchObject({ title: 'besok', due_date: null })
  expect(p('constructor')).toMatchObject({ title: 'constructor' })
})

test('pengulangan', () => {
  expect(nextDue('2026-12-17', 'daily', 17, today)).toBe('2026-12-18')
  expect(nextDue('2026-11-02', 'weekly', 2, today)).toBe('2026-12-21')
  expect(nextDue('2026-12-20', 'weekly', 20, today)).toBe('2026-12-27')
  expect(nextDue('2027-01-31', 'monthly', 31, '2027-01-31')).toBe('2027-02-28')
  expect(nextDue('2027-02-28', 'monthly', 31, '2027-02-28')).toBe('2027-03-31')
  expect(nextDue('2026-08-31', 'monthly', 31, today)).toBe('2026-12-31')
})
