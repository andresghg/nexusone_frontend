import { describe, expect, it } from 'vitest'
import type { AppointmentStatus } from '../types/agenda'
import { conflictingIds, findOverlaps, overlaps, type Slot } from './overlaps'

const at = (hhmm: string) => new Date(`2026-11-28T${hhmm}:00Z`)
const slot = (id: string, from: string, to: string, over: Partial<{ resourceId: string | null; status: AppointmentStatus }> = {}): Slot => ({
  id, startsAt: at(from), endsAt: at(to), resourceId: over.resourceId ?? null, status: over.status ?? 'scheduled',
})
const cand = (from: string, to: string, resourceId: string | null = null, id?: string) => ({ id, startsAt: at(from), endsAt: at(to), resourceId })

describe('overlaps', () => {
  it.each([
    ['parcial por la derecha', ['10:00', '11:00'], ['10:30', '11:30'], true],
    ['parcial por la izquierda', ['10:00', '11:00'], ['09:30', '10:30'], true],
    ['contenida', ['10:00', '12:00'], ['10:30', '11:00'], true],
    ['idéntica', ['10:00', '11:00'], ['10:00', '11:00'], true],
    ['una termina justo cuando empieza la otra', ['10:00', '11:00'], ['11:00', '12:00'], false],
    ['justo antes', ['10:00', '11:00'], ['09:00', '10:00'], false],
    ['separadas', ['10:00', '11:00'], ['12:00', '13:00'], false],
    ['un minuto de cruce', ['10:00', '11:01'], ['11:00', '12:00'], true],
  ] as const)('%s', (_name, a, b, expected) => {
    expect(overlaps({ startsAt: at(a[0]), endsAt: at(a[1]) }, { startsAt: at(b[0]), endsAt: at(b[1]) })).toBe(expected)
    expect(overlaps({ startsAt: at(b[0]), endsAt: at(b[1]) }, { startsAt: at(a[0]), endsAt: at(a[1]) })).toBe(expected) // simétrica
  })
})

describe('findOverlaps', () => {
  const existing = [slot('a', '10:00', '11:00'), slot('b', '11:00', '12:00'), slot('c', '14:00', '15:00')]

  it('devuelve las pendientes con las que se cruza', () => {
    expect(findOverlaps(cand('10:30', '11:30'), existing).map((s) => s.id)).toEqual(['a', 'b'])
  })

  it('un tramo contiguo no cuenta', () => {
    expect(findOverlaps(cand('12:00', '13:00'), existing)).toEqual([])
  })

  it('una cita cancelada, atendida o "no asistió" no ocupa el horario', () => {
    for (const status of ['canceled', 'completed', 'no_show'] as const) {
      expect(findOverlaps(cand('10:00', '11:00'), [slot('x', '10:00', '11:00', { status })]), status).toEqual([])
    }
  })

  it('dos profesionales distintos no se estorban, pero uno consigo mismo sí', () => {
    const list = [slot('a', '10:00', '11:00', { resourceId: 'ana' })]
    expect(findOverlaps(cand('10:00', '11:00', 'luis'), list)).toEqual([])
    expect(findOverlaps(cand('10:00', '11:00', 'ana'), list).map((s) => s.id)).toEqual(['a'])
  })

  it('"sin profesional" solo se cruza con otras "sin profesional"', () => {
    const list = [slot('a', '10:00', '11:00', { resourceId: 'ana' }), slot('b', '10:00', '11:00', { resourceId: null })]
    expect(findOverlaps(cand('10:00', '11:00', null), list).map((s) => s.id)).toEqual(['b'])
  })

  it('al mover una cita no se cruza consigo misma', () => {
    expect(findOverlaps(cand('10:15', '10:45', null, 'a'), existing)).toEqual([])
  })

  it('sin citas no hay cruces', () => {
    expect(findOverlaps(cand('10:00', '11:00'), [])).toEqual([])
  })
})

describe('conflictingIds', () => {
  it('marca ambas citas de un cruce y deja libres las demás', () => {
    expect([...conflictingIds([slot('a', '10:00', '11:00'), slot('b', '10:30', '11:30'), slot('c', '12:00', '13:00')])].sort()).toEqual(['a', 'b'])
  })

  it('una cadena de cruces marca a todas, aunque la primera y la última no se toquen', () => {
    expect([...conflictingIds([slot('a', '10:00', '11:00'), slot('b', '10:30', '11:30'), slot('c', '11:15', '12:00')])].sort()).toEqual(['a', 'b', 'c'])
  })

  it('las canceladas no generan conflicto', () => {
    expect(conflictingIds([slot('a', '10:00', '11:00'), slot('b', '10:00', '11:00', { status: 'canceled' })]).size).toBe(0)
  })

  it('profesionales distintos no entran en conflicto entre sí', () => {
    expect(conflictingIds([slot('a', '10:00', '11:00', { resourceId: 'ana' }), slot('b', '10:00', '11:00', { resourceId: 'luis' })]).size).toBe(0)
  })

  it('una lista vacía o de una sola cita no tiene conflictos', () => {
    expect(conflictingIds([]).size).toBe(0)
    expect(conflictingIds([slot('a', '10:00', '11:00')]).size).toBe(0)
  })
})
