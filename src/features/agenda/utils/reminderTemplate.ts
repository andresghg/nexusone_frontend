/** Las variables que admite la plantilla del recordatorio. */
export const REMINDER_VARIABLES = [
  { key: 'cliente', label: 'Nombre del cliente' },
  { key: 'fecha', label: 'Día de la cita (jueves 10 de diciembre)' },
  { key: 'hora', label: 'Hora de la cita (10:00)' },
  { key: 'profesional', label: 'Profesional que atiende' },
  { key: 'empresa', label: 'Nombre de tu empresa' },
] as const
export type ReminderVariable = (typeof REMINDER_VARIABLES)[number]['key']

export const MAX_TEMPLATE_LENGTH = 1000
/** Lo que se dice cuando la cita no tiene profesional asignado. */
export const NO_RESOURCE_TEXT = 'nuestro equipo'

export const DEFAULT_REMINDER_TEMPLATE = 'Hola {cliente}, te recordamos tu cita el {fecha} a las {hora} con {profesional} en {empresa}. Si no puedes asistir, avísanos con anticipación.'

/** Ejemplo para la vista previa mientras se edita la plantilla. */
export const SAMPLE_VALUES: ReminderValues = { cliente: 'María', fecha: 'jueves 10 de diciembre', hora: '10:00', profesional: 'Ana', empresa: 'Tu empresa' }

export type ReminderValues = Record<ReminderVariable, string>

const KNOWN = new Set<string>(REMINDER_VARIABLES.map((variable) => variable.key))
const TOKEN = /\{([^{}]*)\}/g
const list = REMINDER_VARIABLES.map((variable) => `{${variable.key}}`).join(', ')

export type TemplateCheck = { ok: true } | { ok: false; error: string }

/**
 * ¿Sirve esta plantilla? Debe tener texto, no pasar del límite, usar solo variables que existen y bien cerradas, e incluir
 * el día y la hora (un recordatorio sin ellos no recuerda nada).
 */
export function validateTemplate(template: string): TemplateCheck {
  const text = template.trim()
  if (!text) return { ok: false, error: 'Escribe el mensaje' }
  if (text.length > MAX_TEMPLATE_LENGTH) return { ok: false, error: `El mensaje admite hasta ${MAX_TEMPLATE_LENGTH} caracteres` }

  const names = [...text.matchAll(TOKEN)].map((match) => match[1])
  const unknown = names.find((name) => !KNOWN.has(name))
  if (unknown !== undefined) return { ok: false, error: unknown ? `La variable {${unknown}} no existe. Usa: ${list}` : `Hay unas llaves vacías {}. Usa: ${list}` }
  if (text.replace(TOKEN, '').match(/[{}]/)) return { ok: false, error: 'Hay una llave { } sin cerrar o de más' }
  if (!names.includes('fecha') || !names.includes('hora')) return { ok: false, error: 'El mensaje debe incluir {fecha} y {hora}' }
  return { ok: true }
}

/**
 * Arma el mensaje: cada {variable} se cambia por su valor, en una sola pasada (si un nombre trae llaves, no se vuelve a
 * interpretar). Después se arregla lo que deja una variable vacía: espacios dobles y espacios antes de coma o punto.
 */
export function renderTemplate(template: string, values: ReminderValues): string {
  return template
    .replace(TOKEN, (_whole, name: string) => (KNOWN.has(name) ? values[name as ReminderVariable] : ''))
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/[ \t]+([,.;:!?])/g, '$1')
    .trim()
}

/** "2026-12-10" → "jueves 10 de diciembre", en el idioma de la empresa. */
export function formatReminderDate(date: string, locale: string): string {
  const [year, month, day] = date.split('-').map(Number)
  const instant = new Date(Date.UTC(year, month - 1, day, 12))
  try {
    return new Intl.DateTimeFormat(locale, { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }).format(instant).replace(',', '')
  } catch {
    return date
  }
}
