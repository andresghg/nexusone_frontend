import { describe, expect, it } from 'vitest'
import { APPOINTMENT_STATUSES } from '../types/agenda'
import { ATTENTION, COLOR_LEGEND, statusLook, TODAY } from './agendaColors'

const COLOR = { completed: 'green', no_show: 'orange', canceled: 'red' } as const

describe('statusLook', () => {
  it('una cita pendiente no cambia nada: conserva el color de su profesional', () => expect(statusLook('scheduled')).toBeNull())

  it.each(Object.entries(COLOR))('"%s" usa el color %s en todo: bloque, tarjeta, etiqueta, texto y muestra', (status, color) => {
    const look = statusLook(status as keyof typeof COLOR)!
    for (const [part, classes] of Object.entries(look)) expect(classes, part).toContain(color)
  })

  it('cada estado distinto de pendiente tiene su aspecto, y no hay dos con el mismo color', () => {
    const closed = APPOINTMENT_STATUSES.filter((s) => s !== 'scheduled')
    expect(closed.map((s) => statusLook(s) !== null)).toEqual(closed.map(() => true))
    expect(new Set(closed.map((s) => statusLook(s)!.swatch)).size).toBe(closed.length)
  })

  it('todas las clases con color traen su versión para el modo oscuro, y las de texto un contraste alto en claro', () => {
    for (const s of ['completed', 'no_show', 'canceled'] as const) {
      const look = statusLook(s)!
      for (const part of ['block', 'card', 'badge', 'text'] as const) expect(look[part], `${s}.${part}`).toMatch(/dark:/)
      expect(look.text).toMatch(/text-\w+-700/) // 700 sobre blanco supera el contraste mínimo de lectura
    }
  })
})

describe('ATTENTION y TODAY', () => {
  it('lo que pide atención es ámbar', () => {
    for (const classes of [ATTENTION.text, ATTENTION.ring, ATTENTION.stripe, ATTENTION.badge, ATTENTION.swatch]) expect(classes).toContain('amber')
  })
  it('hoy usa un solo acento (celeste), distinto de los colores de estado', () => {
    for (const classes of [TODAY.pill, TODAY.line, TODAY.dot, TODAY.column, TODAY.swatch]) expect(classes).toContain('sky')
    expect(TODAY.pill).toMatch(/dark:/)
    expect(TODAY.line).toMatch(/dark:/)
    expect(TODAY.dot).toMatch(/dark:/)
  })
})

describe('COLOR_LEGEND', () => {
  it('explica cada color con su texto, para que nada dependa solo del color', () => {
    expect(COLOR_LEGEND.map((i) => i.label)).toEqual(['Hoy', 'Atendida', 'No asistió', 'Cancelada', 'Cruce de horario'])
  })
  it('usa los mismos colores que el resto de la agenda', () => {
    expect(COLOR_LEGEND.map((i) => i.swatch)).toEqual([TODAY.swatch, statusLook('completed')!.swatch, statusLook('no_show')!.swatch, statusLook('canceled')!.swatch, ATTENTION.swatch])
  })
})
