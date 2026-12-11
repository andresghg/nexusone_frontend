import { describe, expect, it } from 'vitest'
import { whatsappLink, whatsappNumber } from './whatsapp'

describe('whatsappNumber · Chile por defecto', () => {
  it.each([
    ['+56 9 1234 5678', '56912345678'],
    ['+56912345678', '56912345678'],
    ['56912345678', '56912345678'],
    ['912345678', '56912345678'],
    ['9 1234 5678', '56912345678'],
    ['09 1234 5678', '56912345678'],
    ['0056 9 1234 5678', '56912345678'],
    ['(56) 9-1234-5678', '56912345678'],
    ['  +56 9 1234 5678  ', '56912345678'],
  ])('"%s" → %s', (raw, expected) => expect(whatsappNumber(raw)).toBe(expected))

  it.each([null, undefined, '', '   ', 'sin teléfono', '---'])('%j no es un teléfono', (raw) => expect(whatsappNumber(raw)).toBeNull())

  it('un fijo chileno no sirve: WhatsApp no le llega', () => {
    expect(whatsappNumber('+56 2 2345 6789')).toBeNull()
    expect(whatsappNumber('225 456 789')).toBeNull()
  })
  it('un número demasiado corto o demasiado largo no sirve', () => {
    expect(whatsappNumber('1234567')).toBeNull()
    expect(whatsappNumber('+1234567')).toBeNull()
    expect(whatsappNumber('+1234567890123456')).toBeNull()
  })
  it('un número de otro país con su +, se respeta tal cual', () => {
    expect(whatsappNumber('+54 9 11 2345 6789')).toBe('5491123456789')
    expect(whatsappNumber('+1 (415) 555-2671')).toBe('14155552671')
  })
  it('con otro país por defecto, un número local lo lleva delante', () => {
    expect(whatsappNumber('11 2345 6789', '54')).toBe('541123456789')
    expect(whatsappNumber('541123456789', '54')).toBe('541123456789')
  })
  it('un número local corto que empieza igual que el prefijo del país no se toma por uno con país', () => {
    expect(whatsappNumber('54123456', '54')).toBe('5454123456') // 8 dígitos: es local, se le antepone el país
    expect(whatsappNumber('5412345678', '54')).toBe('5412345678') // 10 dígitos: ya trae el país
  })
  it('un número local que empieza igual que el prefijo del país no se confunde con él', () => {
    expect(whatsappNumber('56 1234 56', '56')).toBe(null) // corto: se le antepone 56 y no llega a un móvil
  })
})

describe('whatsappLink', () => {
  it('abre el chat de ese número con el mensaje codificado', () => {
    expect(whatsappLink('56912345678', 'Hola María, tu cita es el jueves a las 10:00. ¿Vienes?')).toBe(
      'https://wa.me/56912345678?text=Hola%20Mar%C3%ADa%2C%20tu%20cita%20es%20el%20jueves%20a%20las%2010%3A00.%20%C2%BFVienes%3F',
    )
  })
  it('lo que parece parte de la dirección (& # ? salto de línea) va codificado y no la rompe', () => {
    const url = whatsappLink('56912345678', 'A&B #1?\nlinea 2')
    expect(url).toBe('https://wa.me/56912345678?text=A%26B%20%231%3F%0Alinea%202')
    expect(new URL(url).searchParams.get('text')).toBe('A&B #1?\nlinea 2')
  })
})
