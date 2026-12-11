import { addDays } from '@/features/billing/utils/dates'

export const REMINDER_RANGES = ['hoy', 'manana', '2dias', '7dias'] as const
export type ReminderRange = (typeof REMINDER_RANGES)[number]
export const DEFAULT_REMINDER_RANGE: ReminderRange = 'manana'

export const REMINDER_RANGE_LABELS: Record<ReminderRange, string> = {
  hoy: 'Hoy',
  manana: 'Mañana',
  '2dias': 'Próximos 2 días',
  '7dias': 'Próximos 7 días',
}

const DAYS: Record<ReminderRange, number> = { hoy: 1, manana: 1, '2dias': 2, '7dias': 7 }

/** Los días (fechas locales, ambos incluidos) cuyas citas se recuerdan: "Hoy" es solo hoy; los demás rangos empiezan mañana. */
export function reminderDates(range: ReminderRange, today: string): { from: string; to: string } {
  const from = range === 'hoy' ? today : addDays(today, 1)
  return { from, to: addDays(from, DAYS[range] - 1) }
}
