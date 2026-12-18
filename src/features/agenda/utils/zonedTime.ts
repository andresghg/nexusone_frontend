const DAY_MS = 24 * 60 * 60 * 1000

const formatters = new Map<string, Intl.DateTimeFormat>()
function formatterFor(timeZone: string) {
  let formatter = formatters.get(timeZone)
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('en-US', {
      timeZone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
    })
    formatters.set(timeZone, formatter)
  }
  return formatter
}

/** Hora de pared en esa zona para un instante: componentes sueltos. */
function wallParts(instantMs: number, timeZone: string) {
  const parts = formatterFor(timeZone).formatToParts(new Date(instantMs))
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value)
  return { year: get('year'), month: get('month'), day: get('day'), hour: get('hour') % 24, minute: get('minute'), second: get('second') }
}

/** Diferencia (ms) entre la hora de pared de la zona y UTC en ese instante: −3 h → −10 800 000. */
function offsetMs(instantMs: number, timeZone: string): number {
  const p = wallParts(instantMs, timeZone)
  const wallAsUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second)
  return wallAsUtc - Math.floor(instantMs / 1000) * 1000
}

const pad = (n: number) => String(n).padStart(2, '0')

/** El instante en la zona, como fecha (YYYY-MM-DD) y hora (HH:MM) de pared. */
export function utcToLocal(instant: Date, timeZone: string): { date: string; time: string } {
  const p = wallParts(instant.getTime(), timeZone)
  return { date: `${p.year}-${pad(p.month)}-${pad(p.day)}`, time: `${pad(p.hour)}:${pad(p.minute)}` }
}

/**
 * El instante en que, en esa zona, el reloj marca `date` `time` (YYYY-MM-DD, HH:MM). Maneja los cambios de hora:
 * - Hora que se repite (se retrasa el reloj): vale la primera vez.
 * - Hora que no existe (se adelanta el reloj): se corre hacia adelante lo que se saltó (00:30 → 01:30), como hacen
 *   los calendarios habituales.
 */
export function localToUtc(date: string, time: string, timeZone: string): Date {
  const [year, month, day] = date.split('-').map(Number)
  const [hour, minute] = time.split(':').map(Number)
  const wall = Date.UTC(year, month - 1, day, hour, minute)

  // Los dos desfases posibles alrededor de ese momento (antes y después de un eventual cambio de hora)
  const before = offsetMs(wall - DAY_MS, timeZone)
  const after = offsetMs(wall + DAY_MS, timeZone)
  const candidates = [...new Set([before, after])].map((offset) => ({ offset, instant: wall - offset }))
  const valid = candidates.filter((c) => offsetMs(c.instant, timeZone) === c.offset)

  if (valid.length > 0) return new Date(Math.min(...valid.map((c) => c.instant))) // si hay dos (hora repetida), la primera
  return new Date(wall - before) // hora inexistente: con el desfase de antes del cambio cae adelantada
}

/** Inicio (incluido) y fin (excluido) de un día de calendario en la zona, en UTC. Un día puede durar 23, 24 o 25 horas. */
export function dayBoundsUtc(date: string, timeZone: string): { start: Date; end: Date } {
  const [year, month, day] = date.split('-').map(Number)
  const next = new Date(Date.UTC(year, month - 1, day + 1)).toISOString().slice(0, 10)
  return { start: localToUtc(date, '00:00', timeZone), end: localToUtc(next, '00:00', timeZone) }
}
