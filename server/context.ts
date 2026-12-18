import type { Database } from 'bun:sqlite'
import { HTTPException } from 'hono/http-exception'
import { isDate } from '../shared/dates.ts'

export interface Ctx {
  db: Database
  today: () => string
  /** Waktu sekarang dalam milidetik. Bisa diganti untuk uji. */
  now?: () => number
  passwordHash: string
  secureCookie: boolean
  trustProxy: boolean
  /** Folder backup. Kosong berarti menu Backup tidak tersedia. */
  backupDir?: string
}

export const fail = (status: 400 | 401 | 404 | 409 | 413 | 415 | 422 | 429, message: string): never => {
  throw new HTTPException(status, { message })
}

export type Body = Record<string, unknown>

export function text(v: unknown, label: string, max: number, required = false): string {
  if (typeof v !== 'string') return fail(400, `${label} harus berupa teks`)
  const s = v.trim()
  if (required && !s) fail(400, `${label} belum diisi`)
  if (s.length > max) fail(400, `${label} maksimal ${max} karakter`)
  return s
}

export function date(v: unknown, label: string): string | null {
  if (v === null || v === '') return null
  return isDate(v) ? v : fail(400, `${label} bukan tanggal yang benar`)
}

export function oneOf<T>(v: unknown, options: readonly T[], label: string): T {
  return options.includes(v as T) ? (v as T) : fail(400, `${label} tidak dikenal`)
}

/** Workspace dari alamat. Kosong berarti semua. */
export const scope = (v: string | undefined) => (v ? id(v) : null)

export function id(v: unknown): number {
  const n = Number(v)
  return Number.isSafeInteger(n) && n > 0 ? n : fail(404, 'Data tidak ditemukan')
}
