import type { DisplayFormat } from '@/features/billing/types/billing'
import type {
  AgendaCounts,
  AgendaHourRow,
  AgendaPoint,
  AgendaReport,
  AgendaResourceRow,
  AgendaWeekdayRow,
  DateRange,
  Granularity,
} from '../types/report'
import { sharePercent } from './productsMath'
import { bucketsBetween } from './reportRange'

// Del resultado agrupado de la base al reporte de agenda. Sin acceso a la base ni al navegador: se prueba solo.

export type StatusRow = { status: string; appointments: number; minutes: number }
export type BucketRow = StatusRow & { bucket: string }
export type ResourceStatusRow = StatusRow & { resourceId: string | null; name: string | null }

export const NO_RESOURCE_NAME = 'Sin profesional'

const emptyCounts = (): AgendaCounts => ({ total: 0, scheduled: 0, completed: 0, canceled: 0, noShow: 0 })
const KEY = { scheduled: 'scheduled', completed: 'completed', canceled: 'canceled', no_show: 'noShow' } as const

/** Suma una fila al conteo de su estado; un estado desconocido (no debería existir) no se cuenta. */
function add(counts: AgendaCounts, row: StatusRow): boolean {
  const key = KEY[row.status as keyof typeof KEY]
  if (!key) return false
  counts[key] += row.appointments
  counts.total += row.appointments
  return true
}

/** % de atendidas entre las citas ya cerradas (atendida o no asistió). Pendientes y canceladas no cuentan. */
export function attendanceRate(counts: Pick<AgendaCounts, 'completed' | 'noShow'>): number | null {
  const closed = counts.completed + counts.noShow
  return closed > 0 ? sharePercent(counts.completed, closed) : null
}

type Input = {
  range: DateRange
  granularity: Granularity
  display: DisplayFormat
  buckets: BucketRow[]
  resources: ResourceStatusRow[]
  weekdays: { weekday: number; appointments: number }[]
  hours: { hour: number; appointments: number }[]
}

export function buildAgendaReport({ range, granularity, display, buckets, resources, weekdays, hours }: Input): AgendaReport {
  // Por día (o mes): todos los períodos del rango, también los vacíos
  const byBucket = new Map<string, AgendaCounts>()
  for (const bucket of bucketsBetween(range, granularity)) byBucket.set(bucket, emptyCounts())

  const totals = emptyCounts()
  let bookedMinutes = 0
  let completedMinutes = 0
  for (const row of buckets) {
    const counts = byBucket.get(row.bucket)
    if (!counts || !add(counts, row)) continue
    add(totals, row)
    if (row.status !== 'canceled') bookedMinutes += row.minutes
    if (row.status === 'completed') completedMinutes += row.minutes
  }
  const points: AgendaPoint[] = [...byBucket].map(([bucket, counts]) => ({ bucket, ...counts }))

  // Por profesional (las citas sin profesional van juntas)
  const byResource = new Map<string, AgendaResourceRow>()
  for (const row of resources) {
    const key = row.resourceId ?? 'none'
    const current =
      byResource.get(key) ??
      ({ resourceId: row.resourceId, name: row.resourceId ? (row.name ?? NO_RESOURCE_NAME) : NO_RESOURCE_NAME, ...emptyCounts(), bookedMinutes: 0, attendanceRate: null } as AgendaResourceRow)
    if (add(current, row) && row.status !== 'canceled') current.bookedMinutes += row.minutes
    byResource.set(key, current)
  }
  const resourceRows = [...byResource.values()]
    .map((row) => ({ ...row, bookedMinutes: Math.round(row.bookedMinutes), attendanceRate: attendanceRate(row) }))
    .sort((a, b) => b.total - a.total || a.name.localeCompare(b.name, 'es') || (a.resourceId ?? '').localeCompare(b.resourceId ?? ''))

  const weekdayRows: AgendaWeekdayRow[] = Array.from({ length: 7 }, (_, index) => ({
    weekday: index + 1,
    appointments: weekdays.find((row) => row.weekday === index + 1)?.appointments ?? 0,
  }))
  const hourRows: AgendaHourRow[] = hours
    .filter((row) => row.appointments > 0 && row.hour >= 0 && row.hour <= 23)
    .map((row) => ({ hour: row.hour, appointments: row.appointments }))
    .sort((a, b) => a.hour - b.hour)

  return {
    range,
    granularity,
    display,
    totals: {
      ...totals,
      attendanceRate: attendanceRate(totals),
      cancellationRate: sharePercent(totals.canceled, totals.total),
      bookedMinutes: Math.round(bookedMinutes),
      completedMinutes: Math.round(completedMinutes),
    },
    points,
    resources: resourceRows,
    weekdays: weekdayRows,
    hours: hourRows,
  }
}

/** "1 h 30 min", "45 min", "2 h": un tiempo en minutos, para personas. */
export function durationText(minutes: number): string {
  const total = Math.max(0, Math.round(minutes))
  const hours = Math.floor(total / 60)
  const rest = total % 60
  if (hours === 0) return `${rest} min`
  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`
}
