import { describe, expect, it } from 'vitest'
import { BillingSettingsSchema } from '../schemas/billingSettingsSchema'
import { DEFAULT_BILLING_SETTINGS } from '../types/billing'
import {
  CURRENCY_SUGGESTIONS,
  TIMEZONE_SUGGESTIONS,
  LOCALE_SUGGESTIONS,
  buildCurrencyOptions,
  buildLocaleOptions,
  buildTimezoneOptions,
  getTimezoneOptions,
} from './settingsOptions'

const accepted = (patch: object) => BillingSettingsSchema.safeParse({ ...DEFAULT_BILLING_SETTINGS, ...patch }).success

describe('buildCurrencyOptions', () => {
  const options = buildCurrencyOptions()

  it('trae todas las monedas del navegador, no solo las sugeridas', () => {
    expect(options.length).toBeGreaterThan(150)
    expect(options.length).toBeGreaterThan(CURRENCY_SUGGESTIONS.length * 10)
  })

  it('las más usadas van primero, en el orden sugerido, y no se repiten más abajo', () => {
    expect(options.slice(0, CURRENCY_SUGGESTIONS.length).map((o) => o.value)).toEqual([...CURRENCY_SUGGESTIONS])
    expect(options.slice(0, CURRENCY_SUGGESTIONS.length).every((o) => o.group === 'Más usadas')).toBe(true)
    expect(new Set(options.map((o) => o.value)).size).toBe(options.length)
  })

  it('el resto va ordenado por código', () => {
    const rest = options.slice(CURRENCY_SUGGESTIONS.length).map((o) => o.value)
    expect(rest).toEqual([...rest].sort())
  })

  it('cada moneda lleva su nombre en español', () => {
    const label = (code: string) => options.find((o) => o.value === code)?.label
    expect(label('CLP')).toBe('CLP · Peso chileno')
    expect(label('USD')).toBe('USD · Dólar estadounidense')
    expect(label('JPY')).toBe('JPY · Yen japonés')
  })

  it('el nombre se encuentra también sin tildes', () => {
    expect(options.find((o) => o.value === 'USD')?.keywords).toContain('dolar estadounidense')
  })

  it('todas las monedas de la lista las acepta la validación del formulario', () => {
    for (const option of options) expect(accepted({ currency: option.value }), option.value).toBe(true)
  })
})

describe('buildTimezoneOptions', () => {
  const options = buildTimezoneOptions(new Date('2026-01-15T12:00:00Z'))

  it('trae todas las zonas del navegador, más UTC', () => {
    expect(options.length).toBeGreaterThan(400)
    expect(options.some((o) => o.value === 'UTC')).toBe(true)
    expect(options.some((o) => o.value === 'Asia/Tokyo')).toBe(true)
  })

  it('las más usadas van primero y no se repiten más abajo', () => {
    expect(options.slice(0, TIMEZONE_SUGGESTIONS.length).map((o) => o.value)).toEqual([...TIMEZONE_SUGGESTIONS])
    expect(new Set(options.map((o) => o.value)).size).toBe(options.length)
  })

  it('el resto se agrupa por región, con el nombre en español', () => {
    const group = (zone: string) => options.find((o) => o.value === zone)?.group
    expect(group('Asia/Tokyo')).toBe('Asia')
    expect(group('Europe/Paris')).toBe('Europa')
    expect(group('Pacific/Auckland')).toBe('Pacífico')
    expect(group('America/Santiago')).toBe('Más usadas')
  })

  it('muestra el desfase vigente en la fecha dada', () => {
    const detail = (zone: string) => options.find((o) => o.value === zone)?.detail
    expect(detail('Asia/Tokyo')).toBe('GMT+9')
    expect(detail('UTC')).toMatch(/^GMT(\+0)?$/) // según el motor: «GMT» o «GMT+0»
    // En enero es verano en Chile (GMT-3) y en julio invierno (GMT-4)
    expect(detail('America/Santiago')).toBe('GMT-3')
    const july = buildTimezoneOptions(new Date('2026-07-15T12:00:00Z'))
    expect(july.find((o) => o.value === 'America/Santiago')?.detail).toBe('GMT-4')
  })

  it('se encuentra por ciudad (con o sin guion bajo) y por desfase', () => {
    const keywords = options.find((o) => o.value === 'America/Argentina/Buenos_Aires')?.keywords ?? []
    expect(keywords).toContain('Argentina Buenos Aires')
    expect(keywords).toContain('GMT-3')
    expect(keywords).toContain('UTC-3')
  })

  it('todas las zonas de la lista las acepta la validación del formulario', () => {
    for (const option of options) expect(accepted({ timezone: option.value }), option.value).toBe(true)
  })

  it('getTimezoneOptions arma la lista una sola vez', () => {
    expect(getTimezoneOptions()).toBe(getTimezoneOptions())
  })
})

describe('buildLocaleOptions', () => {
  const options = buildLocaleOptions()

  it('trae los idiomas y regiones comunes, no solo las sugerencias', () => {
    expect(options.length).toBeGreaterThan(60)
  })

  it('los más usados van primero y no se repiten más abajo', () => {
    expect(options.slice(0, LOCALE_SUGGESTIONS.length).map((o) => o.value)).toEqual([...LOCALE_SUGGESTIONS])
    expect(new Set(options.map((o) => o.value)).size).toBe(options.length)
  })

  it('cada uno lleva idioma y país en español, y un ejemplo de número', () => {
    const find = (tag: string) => options.find((o) => o.value === tag)
    expect(find('es-CL')?.label).toBe('es-CL · Español (Chile)')
    expect(find('en-GB')?.label).toBe('en-GB · Inglés (Reino Unido)')
    expect(find('es-CL')?.detail).toBe('1.234,56')
    expect(find('en-US')?.detail).toBe('1,234.56')
    expect(find('en-GB')?.group).toBe('Inglés')
  })

  it('todos los códigos de la lista los acepta la validación del formulario', () => {
    for (const option of options) expect(accepted({ locale: option.value }), option.value).toBe(true)
  })
})
