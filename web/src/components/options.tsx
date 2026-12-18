import { CheckCircle, Circle, Flag, Hourglass, Minus, PlayCircle, Prohibit, Repeat } from '@phosphor-icons/react'
import { PRIORITY, REPEAT, STATUS } from '../lib.tsx'
import { icon, type Option } from './Inputs.tsx'

const STATUS_ICON = { todo: Circle, doing: PlayCircle, waiting: Hourglass, done: CheckCircle }
export const STATUS_OPTIONS: Option[] = (Object.keys(STATUS) as (keyof typeof STATUS)[]).map((k) => ({ value: k, label: STATUS[k], icon: icon(STATUS_ICON[k]) }))
export const PRIORITY_OPTIONS: Option[] = Object.entries(PRIORITY).map(([value, label]) => ({
  value, label, icon: value === '2' ? icon(Minus) : icon(Flag, value === '1' ? 'fill' : 'regular'),
}))
export const REPEAT_OPTIONS: Option[] = [
  { value: '', label: 'Sekali saja', icon: icon(Prohibit) },
  ...Object.entries(REPEAT).map(([value, label]) => ({ value, label, icon: icon(Repeat) })),
]
