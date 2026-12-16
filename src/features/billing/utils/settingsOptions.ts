// Opciones de la configuración de facturación.
// - Moneda y zona horaria: listas COMPLETAS (las que conoce el navegador, vía Intl) para un desplegable con buscador;
//   las "sugerencias" de abajo son las más usadas y salen primero.
// - Idioma y región: lista de los idiomas y regiones más comunes (el navegador no ofrece una lista completa de locales),
//   con un ejemplo de cómo se escribe un número en cada uno.
import type { SearchableOption } from '@/shared/components/SearchableSelect'
import { fold } from '@/shared/components/SearchableSelect'

export const CURRENCY_SUGGESTIONS = [
  'CLP', 'USD', 'EUR', 'ARS', 'PEN', 'COP', 'MXN', 'BRL', 'UYU', 'BOB', 'PYG',
] as const

export const LOCALE_SUGGESTIONS = [
  'es-CL', 'es-AR', 'es-PE', 'es-CO', 'es-MX', 'es-UY', 'es-ES', 'en-US', 'pt-BR',
] as const

export const TIMEZONE_SUGGESTIONS = [
  'America/Santiago',
  'America/Argentina/Buenos_Aires',
  'America/Lima',
  'America/Bogota',
  'America/Mexico_City',
  'America/Montevideo',
  'America/La_Paz',
  'America/Asuncion',
  'America/Sao_Paulo',
  'Europe/Madrid',
  'America/New_York',
  'UTC',
] as const

const MOST_USED = 'Más usadas'

type IntlKey = 'currency' | 'timeZone'

// Intl.supportedValuesOf existe en todos los navegadores y Node actuales; si faltara, quedan las sugerencias.
function supportedValues(key: IntlKey, fallback: readonly string[]): string[] {
  const intl = Intl as typeof Intl & { supportedValuesOf?: (key: IntlKey) => string[] }
  try {
    const values = intl.supportedValuesOf?.(key)
    if (values && values.length > 0) return values
  } catch {
    /* sin soporte: se usan las sugerencias */
  }
  return [...fallback]
}

const upperFirst = (text: string) => text.charAt(0).toLocaleUpperCase() + text.slice(1)

/** Todas las monedas ISO 4217 que conoce el navegador, con su nombre ("CLP · Peso chileno"). Las más usadas primero. */
export function buildCurrencyOptions(displayLocale = 'es'): SearchableOption[] {
  const codes = new Set(supportedValues('currency', CURRENCY_SUGGESTIONS))
  for (const code of CURRENCY_SUGGESTIONS) codes.add(code)

  let names: Intl.DisplayNames | null = null
  try {
    names = new Intl.DisplayNames([displayLocale], { type: 'currency' })
  } catch {
    /* sin nombres: solo el código */
  }

  const toOption = (code: string, group: string): SearchableOption => {
    const name = names?.of(code)
    const readable = name && name !== code ? upperFirst(name) : null
    return {
      value: code,
      label: readable ? `${code} · ${readable}` : code,
      keywords: readable ? [fold(readable)] : [],
      group,
    }
  }

  const common = CURRENCY_SUGGESTIONS.map((code) => toOption(code, MOST_USED))
  const rest = [...codes]
    .filter((code) => !(CURRENCY_SUGGESTIONS as readonly string[]).includes(code))
    .sort()
    .map((code) => toOption(code, 'Todas las monedas'))
  return [...common, ...rest]
}

const REGION_LABELS: Record<string, string> = {
  Africa: 'África',
  America: 'América',
  Antarctica: 'Antártida',
  Arctic: 'Ártico',
  Asia: 'Asia',
  Atlantic: 'Atlántico',
  Australia: 'Australia',
  Europe: 'Europa',
  Indian: 'Índico',
  Pacific: 'Pacífico',
}

function offsetLabel(timeZone: string, now: Date): string | undefined {
  try {
    const parts = new Intl.DateTimeFormat('en', { timeZone, timeZoneName: 'shortOffset' }).formatToParts(now)
    return parts.find((part) => part.type === 'timeZoneName')?.value
  } catch {
    return undefined
  }
}

/** Todas las zonas horarias IANA que conoce el navegador, con su desfase actual ("GMT-3"), por región. Las más usadas primero. */
export function buildTimezoneOptions(now: Date = new Date()): SearchableOption[] {
  const zones = new Set(supportedValues('timeZone', TIMEZONE_SUGGESTIONS))
  for (const zone of TIMEZONE_SUGGESTIONS) zones.add(zone) // 'UTC' no siempre viene en la lista de Intl

  const toOption = (zone: string, group: string): SearchableOption => {
    const detail = offsetLabel(zone, now)
    const city = zone.split('/').slice(1).join(' ').replaceAll('_', ' ')
    return {
      value: zone,
      label: zone,
      detail,
      keywords: [city, fold(city), ...(detail ? [detail, detail.replace('GMT', 'UTC')] : [])].filter(Boolean),
      group,
    }
  }

  const common = TIMEZONE_SUGGESTIONS.map((zone) => toOption(zone, MOST_USED))
  const rest = [...zones]
    .filter((zone) => !(TIMEZONE_SUGGESTIONS as readonly string[]).includes(zone))
    .sort()
    .map((zone) => toOption(zone, REGION_LABELS[zone.split('/')[0]] ?? 'Otras'))
  return [...common, ...rest]
}

let timezoneCache: SearchableOption[] | null = null
/** Igual que `buildTimezoneOptions`, armada una sola vez por carga de la página (son más de 400 zonas). */
export function getTimezoneOptions(): SearchableOption[] {
  return (timezoneCache ??= buildTimezoneOptions())
}

// Idiomas y regiones de uso común. Intl no puede listar todos los locales, así que se parte de esta lista y se
// descarta lo que el navegador no soporte. Cualquier código válido ya guardado se conserva igual (ver SearchableSelect).
const LOCALE_TAGS = [
  // Español
  'es-AR', 'es-BO', 'es-CL', 'es-CO', 'es-CR', 'es-CU', 'es-DO', 'es-EC', 'es-ES', 'es-GT', 'es-HN', 'es-MX',
  'es-NI', 'es-PA', 'es-PE', 'es-PR', 'es-PY', 'es-SV', 'es-US', 'es-UY', 'es-VE',
  // Inglés
  'en-US', 'en-GB', 'en-CA', 'en-AU', 'en-NZ', 'en-IE', 'en-IN', 'en-ZA', 'en-SG',
  // Portugués, francés, alemán, italiano, neerlandés
  'pt-BR', 'pt-PT', 'fr-FR', 'fr-CA', 'fr-BE', 'fr-CH', 'de-DE', 'de-AT', 'de-CH', 'it-IT', 'it-CH', 'nl-NL', 'nl-BE',
  // Otros idiomas europeos
  'ca-ES', 'gl-ES', 'eu-ES', 'sv-SE', 'nb-NO', 'da-DK', 'fi-FI', 'pl-PL', 'cs-CZ', 'sk-SK', 'hu-HU', 'ro-RO',
  'bg-BG', 'el-GR', 'ru-RU', 'uk-UA', 'tr-TR',
  // Asia y Medio Oriente
  'ja-JP', 'ko-KR', 'zh-CN', 'zh-TW', 'zh-HK', 'hi-IN', 'id-ID', 'th-TH', 'vi-VN', 'ms-MY', 'he-IL',
  'ar-SA', 'ar-EG', 'ar-AE', 'ar-MA',
] as const

/** Idiomas y regiones comunes, agrupados por idioma, con un ejemplo de número ("1.234,56"). Los más usados primero. */
export function buildLocaleOptions(displayLocale = 'es'): SearchableOption[] {
  let languages: Intl.DisplayNames | null = null
  let regions: Intl.DisplayNames | null = null
  try {
    languages = new Intl.DisplayNames([displayLocale], { type: 'language' })
    regions = new Intl.DisplayNames([displayLocale], { type: 'region' })
  } catch {
    /* sin nombres: solo el código */
  }

  const supported = new Set(Intl.NumberFormat.supportedLocalesOf([...LOCALE_TAGS, ...LOCALE_SUGGESTIONS]))
  const tags = [...new Set([...LOCALE_SUGGESTIONS, ...LOCALE_TAGS])].filter((tag) => supported.has(tag))

  const toOption = (tag: string, group: string): SearchableOption => {
    const [language, region] = tag.split('-')
    const languageName = languages?.of(language)
    const regionName = region ? regions?.of(region) : undefined
    const readable =
      languageName && languageName !== language ? `${upperFirst(languageName)}${regionName ? ` (${regionName})` : ''}` : null
    return {
      value: tag,
      label: readable ? `${tag} · ${readable}` : tag,
      detail: new Intl.NumberFormat(tag).format(1234.56),
      keywords: readable ? [fold(readable)] : [],
      group,
    }
  }

  const common = LOCALE_SUGGESTIONS.filter((tag) => supported.has(tag)).map((tag) => toOption(tag, MOST_USED))
  const rest = tags
    .filter((tag) => !(LOCALE_SUGGESTIONS as readonly string[]).includes(tag))
    .map((tag) => {
      const languageName = languages?.of(tag.split('-')[0])
      return toOption(tag, languageName ? upperFirst(languageName) : 'Otros')
    })
  return [...common, ...rest]
}
