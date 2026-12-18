import { describe, expect, it } from 'vitest'
import { DEFAULT_REMINDER_TEMPLATE, formatReminderDate, MAX_TEMPLATE_LENGTH, renderTemplate, SAMPLE_VALUES, validateTemplate } from './reminderTemplate'

const error = (text: string) => {
  const check = validateTemplate(text)
  return check.ok ? null : check.error
}

describe('validateTemplate', () => {
  it('el texto por defecto es válido', () => expect(validateTemplate(DEFAULT_REMINDER_TEMPLATE)).toEqual({ ok: true }))
  it('acepta una plantilla con lo mínimo: el día y la hora', () => expect(validateTemplate('Cita {fecha} {hora}')).toEqual({ ok: true }))
  it('acepta repetir una variable', () => expect(validateTemplate('{hora}, {hora}, {fecha}')).toEqual({ ok: true }))
  it('rechaza un mensaje vacío', () => {
    expect(error('')).toBe('Escribe el mensaje')
    expect(error('   \n ')).toBe('Escribe el mensaje')
  })
  it('rechaza uno que pasa del límite', () => expect(error('{fecha} {hora} ' + 'x'.repeat(MAX_TEMPLATE_LENGTH))).toMatch(/hasta 1000 caracteres/))
  it('acepta uno que llega justo al límite', () => expect(validateTemplate(('{fecha}{hora}' + 'x'.repeat(MAX_TEMPLATE_LENGTH)).slice(0, MAX_TEMPLATE_LENGTH))).toEqual({ ok: true }))
  it('rechaza una variable que no existe y dice cuáles hay', () => {
    expect(error('Hola {nombre}, {fecha} {hora}')).toMatch(/^La variable \{nombre\} no existe\. Usa: \{cliente\}, \{fecha\}, \{hora\}, \{profesional\}, \{empresa\}$/)
  })
  it('las variables van en minúscula', () => expect(error('{Fecha} {hora}')).toMatch(/\{Fecha\} no existe/))
  it('rechaza unas llaves vacías', () => expect(error('{} {fecha} {hora}')).toMatch(/llaves vacías/))
  it('rechaza una llave sin cerrar o de más', () => {
    expect(error('{fecha} {hora} {cliente')).toBe('Hay una llave { } sin cerrar o de más')
    expect(error('{fecha} {hora} cliente}')).toBe('Hay una llave { } sin cerrar o de más')
    expect(error('{fecha} {hora} {{cliente}')).toBe('Hay una llave { } sin cerrar o de más')
  })
  it('rechaza una plantilla sin la fecha o sin la hora', () => {
    expect(error('Hola {cliente}, tu cita es a las {hora}')).toBe('El mensaje debe incluir {fecha} y {hora}')
    expect(error('Hola {cliente}, tu cita es el {fecha}')).toBe('El mensaje debe incluir {fecha} y {hora}')
    expect(error('Hola, te esperamos')).toBe('El mensaje debe incluir {fecha} y {hora}')
  })
})

describe('renderTemplate', () => {
  it('cambia cada variable por su valor', () => {
    expect(renderTemplate(DEFAULT_REMINDER_TEMPLATE, SAMPLE_VALUES)).toBe('Hola María, te recordamos tu cita el jueves 10 de diciembre a las 10:00 con Ana en Tu empresa. Si no puedes asistir, avísanos con anticipación.')
  })
  it('una variable repetida se cambia en todas partes', () => expect(renderTemplate('{hora} y {hora}', SAMPLE_VALUES)).toBe('10:00 y 10:00'))
  it('sin cliente no deja "Hola ,": arregla el espacio antes de la coma', () => {
    expect(renderTemplate('Hola {cliente}, tu cita: {fecha} {hora}', { ...SAMPLE_VALUES, cliente: '' })).toBe('Hola, tu cita: jueves 10 de diciembre 10:00')
  })
  it('un valor vacío no deja espacios dobles', () => expect(renderTemplate('a {cliente} b', { ...SAMPLE_VALUES, cliente: '' })).toBe('a b'))
  it('un valor con llaves no se vuelve a interpretar', () => {
    expect(renderTemplate('Hola {cliente} {fecha} {hora}', { ...SAMPLE_VALUES, cliente: '{hora} {empresa}' })).toBe('Hola {hora} {empresa} jueves 10 de diciembre 10:00')
  })
  it('conserva los saltos de línea', () => expect(renderTemplate('Hola {cliente}\n{fecha} {hora}', SAMPLE_VALUES)).toBe('Hola María\njueves 10 de diciembre 10:00'))
  it('un nombre como {constructor} o {toString} no saca a la luz código de JavaScript', () => {
    expect(renderTemplate('x {constructor} {toString} {__proto__} y', SAMPLE_VALUES)).toBe('x y')
  })
  it('una variable desconocida (de una plantilla vieja) se quita en vez de salir escrita', () => expect(renderTemplate('x {otra} y', SAMPLE_VALUES)).toBe('x y'))
  it('un texto sin variables sale igual', () => expect(renderTemplate('Te esperamos.', SAMPLE_VALUES)).toBe('Te esperamos.'))
})

describe('formatReminderDate', () => {
  it('día de la semana, número y mes, en el idioma de la empresa y sin coma', () => {
    expect(formatReminderDate('2026-12-10', 'es-CL')).toBe('jueves 10 de diciembre')
    expect(formatReminderDate('2026-03-01', 'es-CL')).toBe('domingo 1 de marzo')
  })
  it('no depende de la zona horaria del servidor ni del cambio de hora', () => {
    expect(formatReminderDate('2026-09-06', 'es-CL')).toBe('domingo 6 de septiembre')
  })
  it('un idioma inválido no rompe: devuelve la fecha tal cual', () => expect(formatReminderDate('2026-12-10', 'xx-invalid-locale-zz')).toBe('2026-12-10'))
})
