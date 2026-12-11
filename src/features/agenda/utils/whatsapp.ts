/** Prefijo de país que se supone cuando el número no lo trae (Chile). */
export const DEFAULT_COUNTRY_CODE = '56'

const MIN_DIGITS = 8
const MAX_DIGITS = 15 // el máximo de un número internacional (E.164)

/**
 * Un teléfono escrito a mano → el número internacional solo con dígitos que pide WhatsApp ("56912345678"), o null si no se
 * puede usar ("sin teléfono válido"). Acepta "+56 9 1234 5678", "9 1234 5678", "09-1234 5678", "0056 9…", "(56) 9…".
 * Un número chileno que no empieza con 9 es fijo: WhatsApp no llega a un fijo, así que tampoco se acepta.
 */
export function whatsappNumber(raw: string | null | undefined, countryCode = DEFAULT_COUNTRY_CODE): string | null {
  if (!raw) return null
  const text = raw.trim()
  let digits = text.replace(/\D/g, '')
  if (!digits) return null

  if (text.startsWith('+')) {
    // ya trae el país
  } else if (digits.startsWith('00')) {
    digits = digits.slice(2)
  } else {
    digits = digits.replace(/^0+/, '') // el 0 de marcación nacional
    const hasCountry = digits.startsWith(countryCode) && digits.length >= countryCode.length + MIN_DIGITS
    if (!hasCountry) digits = countryCode + digits
  }

  if (digits.length < MIN_DIGITS || digits.length > MAX_DIGITS || digits.startsWith('0')) return null
  if (digits.startsWith('56') && !/^569\d{8}$/.test(digits)) return null
  return digits
}

/** Enlace que abre WhatsApp con el chat de ese número y el mensaje ya escrito (la persona solo lo envía). */
export const whatsappLink = (number: string, message: string) => `https://wa.me/${number}?text=${encodeURIComponent(message)}`
