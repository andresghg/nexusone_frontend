// @vitest-environment jsdom
import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { DayAgenda } from './DayAgenda'
import { WeekAgenda } from './WeekAgenda'
import { appointment, NOW_ISO } from './fixtures.test-util'

afterEach(cleanup)
const handlers = (over: Record<string, unknown> = {}) => ({ conflictIds: new Set<string>(), canEdit: true, now: new Date(NOW_ISO), onEdit: vi.fn(), onStatus: vi.fn(), onDelete: vi.fn(), ...over })

describe('DayAgenda', () => {
  it('lista las citas en el orden recibido', () => {
    render(<DayAgenda appointments={[appointment({ id: '1', title: 'Primera' }), appointment({ id: '2', title: 'Segunda', startTime: '11:00' })]} onCreate={vi.fn()} {...handlers()} />)
    const items = within(screen.getByRole('list', { name: 'Citas del día' })).getAllByRole('listitem')
    expect(items.map((li) => within(li).getByRole('article').getAttribute('aria-label'))).toEqual(['10:00, Primera', '11:00, Segunda'])
  })

  it('marca como cruzadas solo las citas indicadas', () => {
    render(<DayAgenda appointments={[appointment({ id: '1', title: 'A' }), appointment({ id: '2', title: 'B' })]} onCreate={vi.fn()} {...handlers({ conflictIds: new Set(['2']) })} />)
    expect(screen.getAllByText('Se cruza con otra cita')).toHaveLength(1)
    expect(within(screen.getByRole('article', { name: '10:00, B' })).getByText('Se cruza con otra cita')).toBeTruthy()
  })

  it('un día sin citas lo dice y permite agendar', async () => {
    const onCreate = vi.fn()
    render(<DayAgenda appointments={[]} onCreate={onCreate} {...handlers()} />)
    expect(screen.getByText('No hay citas este día')).toBeTruthy()
    await userEvent.click(screen.getByRole('button', { name: /Agendar una cita/ }))
    expect(onCreate).toHaveBeenCalledTimes(1)
  })

  it('un día sin citas, sin permiso para modificar, no ofrece agendar', () => {
    render(<DayAgenda appointments={[]} onCreate={vi.fn()} {...handlers({ canEdit: false })} />)
    expect(screen.getByText('No hay citas este día')).toBeTruthy()
    expect(screen.queryByRole('button', { name: /Agendar/ })).toBeNull()
  })
})

describe('WeekAgenda', () => {
  const dates = ['2026-11-23', '2026-11-24', '2026-11-25', '2026-11-26', '2026-11-27', '2026-11-28', '2026-11-29']
  const week = (appointments = [appointment()], over: Record<string, unknown> = {}) =>
    render(<WeekAgenda dates={dates} appointments={appointments} today="2026-11-28" locale="es-CL" dayHref={(d) => `/agenda?fecha=${d}`} {...handlers(over)} />)

  it('muestra los siete días, cada uno con su sección', () => {
    week()
    expect(screen.getAllByRole('region')).toHaveLength(7)
    expect(screen.getByRole('region', { name: /sábado.*28/i })).toBeTruthy()
  })

  it('cada cita aparece en el día en que empieza, y los días vacíos lo dicen', () => {
    week([appointment({ id: '1', title: 'Del martes', date: '2026-11-24' }), appointment({ id: '2', title: 'Del sábado', date: '2026-11-28' })])
    expect(within(screen.getByRole('region', { name: /martes/i })).getByText('Del martes')).toBeTruthy()
    expect(within(screen.getByRole('region', { name: /sábado/i })).getByText('Del sábado')).toBeTruthy()
    expect(screen.getAllByText('Sin citas')).toHaveLength(5)
  })

  it('una cita de una fecha fuera de la semana no se muestra', () => {
    week([appointment({ id: '1', title: 'Fuera', date: '2026-12-15' })])
    expect(screen.queryByText('Fuera')).toBeNull()
    expect(screen.getAllByText('Sin citas')).toHaveLength(7)
  })

  it('el encabezado de cada día lleva a su vista del día', () => {
    week()
    const link = within(screen.getByRole('region', { name: /martes/i })).getByRole('link')
    expect(link.getAttribute('href')).toBe('/agenda?fecha=2026-11-24')
  })

  it('el día de hoy se distingue con texto para el lector de pantalla y con aria-current', () => {
    week()
    const today = within(screen.getByRole('region', { name: /sábado/i })).getByRole('link')
    expect(today.getAttribute('aria-current')).toBe('date')
    expect(today.textContent).toContain('(hoy)')
    const other = within(screen.getByRole('region', { name: /martes/i })).getByRole('link')
    expect(other.getAttribute('aria-current')).toBeNull()
    expect(other.textContent).not.toContain('(hoy)')
  })

  it('las tarjetas son compactas y marcan los cruces', () => {
    week([appointment({ id: '1', title: 'A', notes: 'Una nota' })], { conflictIds: new Set(['1']) })
    expect(screen.queryByText('Una nota')).toBeNull()
    expect(screen.getByText('Se cruza con otra cita')).toBeTruthy()
  })

  it('el orden de citas dentro de un día es el recibido', () => {
    week([appointment({ id: '1', title: 'Temprano', startTime: '09:00' }), appointment({ id: '2', title: 'Tarde', startTime: '16:00' })])
    const list = within(screen.getByRole('region', { name: /sábado/i })).getByRole('list')
    expect(within(list).getAllByRole('article').map((a) => a.getAttribute('aria-label'))).toEqual(['09:00, Temprano', '16:00, Tarde'])
  })
})
