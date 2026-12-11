// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { AgendaDayHours } from '../types/agenda'
import { PX_PER_MINUTE } from '../utils/timeGrid'
import { DEFAULT_HOURS } from '../utils/workingHours'
import { DayAgenda } from './DayAgenda'
import { WeekAgenda } from './WeekAgenda'
import { appointment, NOW_ISO } from './fixtures.test-util'

afterEach(cleanup)
const handlers = (over: Record<string, unknown> = {}) => ({ conflictIds: new Set<string>(), canEdit: true, now: new Date(NOW_ISO), onEdit: vi.fn(), onStatus: vi.fn(), onDelete: vi.fn(), ...over })
const hours = (over: Record<number, Partial<AgendaDayHours>> = {}): AgendaDayHours[] => DEFAULT_HOURS.map((d) => ({ ...d, open: '09:00', close: '18:00', ...over[d.weekday] }))
const SATURDAY = '2026-11-28' // weekday 6
const px = (minutes: number) => `${minutes * PX_PER_MINUTE}px`

const day = (appointments = [appointment()], over: Record<string, unknown> = {}, h = hours()) => {
  const onCreate = vi.fn()
  const onCreateAt = vi.fn()
  const view = render(<DayAgenda date={SATURDAY} appointments={appointments} hours={h} today={SATURDAY} nowTime="08:00" locale="es-CL" onCreate={onCreate} onCreateAt={onCreateAt} onMove={vi.fn()} {...handlers(over)} />)
  return { onCreate, onCreateAt, ...view }
}
const column = (container: HTMLElement) => container.querySelector('[data-slot="day-column"]') as HTMLElement
const block = (title: string) => screen.getByText(title).closest('li') as HTMLElement

describe('DayAgenda · grilla del día', () => {
  it('dibuja cada cita como un bloque: su alto es su duración y su lugar es su hora', () => {
    day([appointment({ title: 'Control' })]) // 10:00–10:45, la grilla empieza a las 09:00
    const el = block('Control')
    expect(el.style.top).toBe(`${60 * PX_PER_MINUTE + 1}px`)
    expect(el.style.height).toBe(`${45 * PX_PER_MINUTE - 2}px`)
  })

  it('la grilla cubre el horario de atención: 09:00 a 18:00 son 9 horas de alto', () => {
    const { container } = day()
    expect(container.querySelector('section')!.style.height).toBe(px(9 * 60))
  })

  it('las citas se listan dentro de "Citas del día"', () => {
    day([appointment({ id: '1', title: 'Primera' }), appointment({ id: '2', title: 'Segunda', startTime: '12:00', endTime: '12:45' })])
    expect(within(screen.getByRole('list', { name: 'Citas del día' })).getAllByRole('listitem')).toHaveLength(2)
  })

  it('dos citas que se cruzan quedan lado a lado, sin taparse', () => {
    day([appointment({ id: '1', title: 'A' }), appointment({ id: '2', title: 'B' })])
    expect(block('A').style.width).toBe('calc(50% - 2px)')
    expect(block('A').style.left).toBe('calc(0% + 1px)')
    expect(block('B').style.left).toBe('calc(50% + 1px)')
  })

  it('una cita fuera del horario extiende la grilla para verse, y esa franja queda sombreada', () => {
    const { container } = day([appointment({ title: 'Madrugada', startTime: '07:30', endTime: '08:15', durationMinutes: 45 })])
    expect(container.querySelector('section')!.style.height).toBe(px(11 * 60)) // 07:00–18:00
    const bands = container.querySelectorAll('[data-slot="closed-band"]')
    expect(bands).toHaveLength(1)
    expect((bands[0] as HTMLElement).style.height).toBe(px(2 * 60)) // 07:00–09:00 fuera del horario
  })

  it('dentro del horario no hay franjas sombreadas; un día cerrado se sombrea entero', () => {
    expect(day().container.querySelectorAll('[data-slot="closed-band"]')).toHaveLength(0)
    cleanup()
    const { container } = day([], {}, hours({ 6: { closed: true } }))
    expect(container.querySelectorAll('[data-slot="closed-band"]')).toHaveLength(1)
  })

  it('la línea de "ahora" aparece solo hoy y dentro de las horas que se ven', () => {
    const inside = render(<DayAgenda date={SATURDAY} appointments={[]} hours={hours()} today={SATURDAY} nowTime="12:10" locale="es-CL" onCreate={vi.fn()} onCreateAt={vi.fn()} onMove={vi.fn()} {...handlers()} />)
    const line = inside.container.querySelector('[data-slot="now-line"]') as HTMLElement
    expect(parseFloat(line.style.top)).toBeCloseTo(190 * PX_PER_MINUTE, 2) // 12:10 − 09:00
    cleanup()
    const otherDay = render(<DayAgenda date={SATURDAY} appointments={[]} hours={hours()} today="2026-11-27" nowTime="12:10" locale="es-CL" onCreate={vi.fn()} onCreateAt={vi.fn()} onMove={vi.fn()} {...handlers()} />)
    expect(otherDay.container.querySelector('[data-slot="now-line"]')).toBeNull()
    cleanup()
    const night = render(<DayAgenda date={SATURDAY} appointments={[]} hours={hours()} today={SATURDAY} nowTime="22:00" locale="es-CL" onCreate={vi.fn()} onCreateAt={vi.fn()} onMove={vi.fn()} {...handlers()} />)
    expect(night.container.querySelector('[data-slot="now-line"]')).toBeNull()
  })

  it('un clic en un hueco libre agenda a esa hora, al cuarto de hora', () => {
    const { container, onCreateAt } = day([])
    fireEvent.click(column(container), { clientY: 60 * PX_PER_MINUTE + 3 })
    expect(onCreateAt).toHaveBeenCalledWith(SATURDAY, '10:00')
    fireEvent.click(column(container), { clientY: 105 * PX_PER_MINUTE })
    expect(onCreateAt).toHaveBeenLastCalledWith(SATURDAY, '10:45')
  })

  it('sin permiso para modificar, un clic en el hueco no agenda', () => {
    const { container, onCreateAt } = day([], { canEdit: false })
    fireEvent.click(column(container), { clientY: 100 })
    expect(onCreateAt).not.toHaveBeenCalled()
  })

  it('un clic sobre una cita abre su menú y no agenda otra encima', async () => {
    const user = userEvent.setup()
    const { onCreateAt } = day([appointment({ title: 'Control' })])
    await user.click(screen.getByRole('button', { name: 'Acciones de la cita Control' }))
    expect(await screen.findByRole('menuitem', { name: 'Editar' })).toBeTruthy()
    expect(onCreateAt).not.toHaveBeenCalled()
  })

  it('el menú de la cita ofrece editar y llama a quien corresponde', async () => {
    const user = userEvent.setup()
    const h = handlers()
    const cita = appointment({ title: 'Control' })
    render(<DayAgenda date={SATURDAY} appointments={[cita]} hours={hours()} today={SATURDAY} nowTime="08:00" locale="es-CL" onCreate={vi.fn()} onCreateAt={vi.fn()} onMove={vi.fn()} {...h} />)
    await user.click(screen.getByRole('button', { name: 'Acciones de la cita Control' }))
    await user.click(await screen.findByRole('menuitem', { name: 'Editar' }))
    expect(h.onEdit).toHaveBeenCalledWith(cita)
  })

  it('marca como cruzadas solo las citas indicadas, con texto para el lector de pantalla', () => {
    day([appointment({ id: '1', title: 'A', startTime: '09:00', endTime: '09:30', durationMinutes: 30 }), appointment({ id: '2', title: 'B', startTime: '12:00', endTime: '12:30', durationMinutes: 30 })], { conflictIds: new Set(['2']) })
    expect(screen.getAllByText('Se cruza con otra cita')).toHaveLength(1)
    expect(within(block('B')).getByText('Se cruza con otra cita')).toBeTruthy()
  })

  it('una cancelada se ve tachada, en rojo y con su estado dicho en texto', () => {
    day([appointment({ title: 'Control', status: 'canceled' })])
    expect(screen.getByText('Control').className).toContain('line-through')
    expect(block('Control').className).toContain('bg-red-100')
    expect(within(block('Control')).getAllByText('Cancelada').length).toBeGreaterThan(0) // el estado no depende solo del color
  })

  it('una atendida se ve en verde y una que no asistió en naranja, sin perder el borde de su profesional', () => {
    day([
      appointment({ id: '1', title: 'Atendida X', status: 'completed', resourceId: 'r', resourceName: 'Ana', resourceColor: 'teal' }),
      appointment({ id: '2', title: 'Ausente X', status: 'no_show', startTime: '12:00', endTime: '12:45' }),
    ])
    expect(block('Atendida X').className).toContain('bg-green-100')
    expect(block('Atendida X').className).toContain('border-l-teal-600')
    expect(block('Atendida X').className).not.toContain('bg-teal-50') // el estado manda sobre el fondo del profesional
    expect(block('Ausente X').className).toContain('bg-orange-100')
  })

  it('una cita pendiente conserva el color de su profesional', () => {
    day([appointment({ title: 'Pendiente X', resourceId: 'r', resourceName: 'Ana', resourceColor: 'blue' })])
    expect(block('Pendiente X').className).toContain('bg-blue-50')
    expect(block('Pendiente X').className).not.toMatch(/bg-(green|red|orange)-/)
  })

  it('cada estado lleva su icono del color de su estado, y una pendiente no lleva ninguno', () => {
    day([
      appointment({ id: '1', title: 'A1', status: 'completed', startTime: '09:00', endTime: '09:30', durationMinutes: 30 }),
      appointment({ id: '2', title: 'A2', status: 'canceled', startTime: '10:00', endTime: '10:30', durationMinutes: 30 }),
      appointment({ id: '3', title: 'A3', status: 'no_show', startTime: '11:00', endTime: '11:30', durationMinutes: 30 }),
      appointment({ id: '4', title: 'A4', startTime: '12:00', endTime: '12:30', durationMinutes: 30 }),
    ])
    expect(block('A1').querySelector('svg.text-green-700')).toBeTruthy()
    expect(block('A2').querySelector('svg.text-red-700')).toBeTruthy()
    expect(block('A3').querySelector('svg.text-orange-700')).toBeTruthy()
    expect(block('A4').querySelector('svg')).toBeNull()
  })

  it('una cita que se cruza lleva el anillo ámbar y su aviso; las demás no', () => {
    day([appointment({ id: '1', title: 'Cruzada' }), appointment({ id: '2', title: 'Normal', startTime: '12:00', endTime: '12:30', durationMinutes: 30 })], { conflictIds: new Set(['1']) })
    expect(block('Cruzada').className).toContain('ring-amber-500')
    expect(block('Cruzada').querySelector('svg.text-amber-700')).toBeTruthy()
    expect(block('Normal').className).not.toContain('ring-amber')
    expect(block('Normal').querySelector('svg')).toBeNull()
  })

  it('el aviso de cruce se corre a un lado si la cita ya tiene el icono de su estado, para no taparse', () => {
    day([appointment({ id: '1', title: 'Cita abierta', startTime: '09:00', endTime: '09:30', durationMinutes: 30 }), appointment({ id: '2', title: 'Cita cerrada', status: 'completed', startTime: '12:00', endTime: '12:30', durationMinutes: 30 })], { conflictIds: new Set(['1', '2']) })
    expect(block('Cita abierta').querySelector('svg.text-amber-700')!.getAttribute('class')).toContain('right-1')
    expect(block('Cita cerrada').querySelector('svg.text-amber-700')!.getAttribute('class')).toContain('right-5')
  })

  it('solo una cancelada se ve atenuada: una atendida conserva todo su color', () => {
    day([appointment({ id: '1', title: 'Cancelada Y', status: 'canceled' }), appointment({ id: '2', title: 'Atendida Y', status: 'completed', startTime: '12:00', endTime: '12:45' })])
    expect(block('Cancelada Y').className).toContain('opacity-80')
    expect(block('Atendida Y').className).not.toContain('opacity')
  })

  it('el estado de una cita muy corta se dice igual, para el lector de pantalla', () => {
    day([appointment({ title: 'Breve', status: 'completed', startTime: '10:00', endTime: '10:05', durationMinutes: 5 })])
    expect(within(block('Breve')).getByText('Atendida').className).toContain('sr-only')
  })

  it('hoy lleva el acento: la columna de hoy, la línea de ahora y el encabezado de la semana', () => {
    const { container } = day([], {}, hours())
    expect(column(container).className).toContain('bg-sky-500/5')
    cleanup()
    const inside = render(<DayAgenda date={SATURDAY} appointments={[]} hours={hours()} today={SATURDAY} nowTime="12:10" locale="es-CL" onCreate={vi.fn()} onCreateAt={vi.fn()} onMove={vi.fn()} {...handlers()} />)
    const line = inside.container.querySelector('[data-slot="now-line"]') as HTMLElement
    expect(line.className).toContain('border-sky-600')
    expect(line.className).not.toContain('red')
  })

  it('un día que no es hoy no lleva el acento', () => {
    const { container } = render(<DayAgenda date={SATURDAY} appointments={[]} hours={hours()} today="2026-11-20" nowTime="08:00" locale="es-CL" onCreate={vi.fn()} onCreateAt={vi.fn()} onMove={vi.fn()} {...handlers()} />)
    expect(column(container).className).not.toContain('sky')
  })

  it('solo se pueden arrastrar las citas pendientes, y solo con permiso para modificar', () => {
    day([appointment({ id: '1', title: 'Pendiente' }), appointment({ id: '2', title: 'Atendida', status: 'completed', startTime: '12:00', endTime: '12:45' })])
    const draggable = (title: string) => screen.getByRole('button', { name: `Acciones de la cita ${title}` }).getAttribute('aria-roledescription')
    expect(draggable('Pendiente')).toBe('draggable')
    expect(draggable('Atendida')).toBeNull()
    cleanup()
    day([appointment({ title: 'Solo lectura' })], { canEdit: false })
    expect(document.querySelector('[aria-roledescription="draggable"]')).toBeNull()
  })

  it('explica cómo mover una cita, también para quien no usa el mouse', () => {
    day([appointment({ title: 'Control' })])
    const id = screen.getByRole('button', { name: 'Acciones de la cita Control' }).getAttribute('aria-describedby')!
    expect(document.getElementById(id)!.textContent).toMatch(/arrástrala con el mouse.*teclado.*Editar/)
  })

  it('un clic normal sobre la cita abre el menú, y Escape lo cierra', async () => {
    const user = userEvent.setup()
    day([appointment({ title: 'Control' })])
    const trigger = screen.getByRole('button', { name: 'Acciones de la cita Control' })
    expect(trigger.getAttribute('aria-expanded')).toBe('false')
    await user.click(trigger)
    expect(await screen.findByRole('menuitem', { name: 'Eliminar' })).toBeTruthy()
    expect(trigger.getAttribute('aria-expanded')).toBe('true')
    await user.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByRole('menuitem', { name: 'Eliminar' })).toBeNull())
  })

  it('con el teclado el menú se abre con Enter y el foco vuelve al botón de la cita al cerrarlo', async () => {
    const user = userEvent.setup()
    day([appointment({ title: 'Control' })])
    const trigger = screen.getByRole('button', { name: 'Acciones de la cita Control' })
    trigger.focus()
    await user.keyboard('{Enter}')
    expect(await screen.findByRole('menuitem', { name: 'Editar' })).toBeTruthy()
    await user.keyboard('{Escape}')
    await waitFor(() => expect(document.activeElement).toBe(trigger))
  })

  it('sin permiso para modificar las citas se ven pero no tienen menú', () => {
    day([appointment({ title: 'Control' })], { canEdit: false })
    expect(screen.getByText('Control')).toBeTruthy()
    expect(screen.queryByRole('button', { name: /Acciones/ })).toBeNull()
  })

  it('un día sin citas lo dice, permite agendar y la grilla sigue ahí', async () => {
    const { onCreate, container } = day([])
    expect(screen.getByText('No hay citas este día')).toBeTruthy()
    await userEvent.click(screen.getByRole('button', { name: /Agendar una cita/ }))
    expect(onCreate).toHaveBeenCalledTimes(1)
    expect(column(container)).toBeTruthy()
  })

  it('un día sin citas, sin permiso para modificar, no ofrece agendar', () => {
    day([], { canEdit: false })
    expect(screen.getByText('No hay citas este día')).toBeTruthy()
    expect(screen.queryByRole('button', { name: /Agendar/ })).toBeNull()
  })

  it('una cita muy corta no se achica hasta desaparecer', () => {
    day([appointment({ title: 'Breve', startTime: '10:00', endTime: '10:05', durationMinutes: 5 })])
    expect(parseFloat(block('Breve').style.height)).toBeGreaterThanOrEqual(22)
  })

  it('el color del profesional se ve en el borde de la cita', () => {
    day([appointment({ title: 'Con Ana', resourceId: 'r', resourceName: 'Ana', resourceColor: 'teal' })])
    expect(block('Con Ana').className).toContain('border-l-teal-600')
  })
})

describe('WeekAgenda · grilla de la semana', () => {
  const dates = ['2026-11-23', '2026-11-24', '2026-11-25', '2026-11-26', '2026-11-27', '2026-11-28', '2026-11-29']
  const week = (appointments = [appointment()], over: Record<string, unknown> = {}, h = hours()) => {
    const onCreateAt = vi.fn()
    const view = render(<WeekAgenda dates={dates} appointments={appointments} hours={h} today="2026-11-28" nowTime="12:10" locale="es-CL" dayHref={(d) => `/agenda?fecha=${d}`} onCreateAt={onCreateAt} onMove={vi.fn()} {...handlers(over)} />)
    return { onCreateAt, ...view }
  }

  it('muestra los siete días, cada uno con su columna', () => {
    week()
    expect(screen.getAllByRole('region')).toHaveLength(7)
    expect(screen.getByRole('region', { name: /sábado.*28/i })).toBeTruthy()
  })

  it('cada cita aparece en el día en que empieza', () => {
    week([appointment({ id: '1', title: 'Del martes', date: '2026-11-24' }), appointment({ id: '2', title: 'Del sábado', date: '2026-11-28' })])
    expect(within(screen.getByRole('region', { name: /martes/i })).getByText('Del martes')).toBeTruthy()
    expect(within(screen.getByRole('region', { name: /sábado/i })).getByText('Del sábado')).toBeTruthy()
    expect(screen.queryByText('Sin citas')).toBeNull()
  })

  it('una cita de una fecha fuera de la semana no se muestra, y no cambia las horas que se ven', () => {
    const { container } = week([appointment({ id: '1', title: 'Fuera', date: '2026-12-15', startTime: '06:00' })])
    expect(screen.queryByText('Fuera')).toBeNull()
    expect(container.querySelector('section')!.style.height).toBe(px(9 * 60))
  })

  it('el encabezado de cada día lleva a su vista del día', () => {
    week()
    expect(screen.getByRole('link', { name: /mar.*24/i }).getAttribute('href')).toBe('/agenda?fecha=2026-11-24')
  })

  it('el día de hoy se distingue con texto para el lector de pantalla, con aria-current y con el acento', () => {
    week()
    const today = screen.getByRole('link', { name: /sáb.*28/i })
    expect(today.className).toContain('bg-sky-700')
    expect(today.getAttribute('aria-current')).toBe('date')
    expect(today.textContent).toContain('(hoy)')
    const other = screen.getByRole('link', { name: /mar.*24/i })
    expect(other.getAttribute('aria-current')).toBeNull()
    expect(other.textContent).not.toContain('(hoy)')
  })

  it('las horas abarcan el día que abre más temprano y el que cierra más tarde', () => {
    const { container } = week([], {}, hours({ 2: { open: '07:00' }, 6: { close: '20:00' } }))
    expect(container.querySelector('section')!.style.height).toBe(px(13 * 60)) // 07:00–20:00
  })

  it('el domingo cerrado se sombrea entero y los demás días solo fuera de horario', () => {
    const { container } = week([], {}, hours({ 7: { closed: true }, 1: { open: '07:00' } }))
    const sunday = within(screen.getByRole('region', { name: /domingo/i })).queryAllByText('', { selector: '[data-slot="closed-band"]' })
    expect(sunday).toHaveLength(1)
    expect(container.querySelectorAll('[data-slot="closed-band"]').length).toBeGreaterThanOrEqual(2)
  })

  it('las citas que se cruzan se escalonan para seguir siendo legibles en una columna angosta', () => {
    week([appointment({ id: '1', title: 'A' }), appointment({ id: '2', title: 'B' }), appointment({ id: '3', title: 'C' })])
    const left = (t: string) => (screen.getByText(t).closest('li') as HTMLElement).style.left
    expect([left('A'), left('B'), left('C')]).toEqual(['calc(0% + 1px)', 'calc(16% + 1px)', 'calc(32% + 1px)'])
    expect((screen.getByText('C').closest('li') as HTMLElement).style.width).toBe('calc(68% - 2px)')
    // La de adelante queda por encima, no escondida detrás de la anterior
    const z = (t: string) => Number((screen.getByText(t).closest('li') as HTMLElement).style.zIndex)
    expect(z('A')).toBeLessThan(z('B'))
    expect(z('B')).toBeLessThan(z('C'))
  })

  it('un clic en el hueco de una columna agenda en ESE día', () => {
    const { container, onCreateAt } = week([])
    fireEvent.click(container.querySelectorAll('[data-slot="day-column"]')[1], { clientY: 2 * 60 * PX_PER_MINUTE })
    expect(onCreateAt).toHaveBeenCalledWith('2026-11-24', '11:00')
  })

  it('marca los cruces y la línea de "ahora" solo en el día de hoy', () => {
    const { container } = week([appointment({ id: '1', title: 'A' })], { conflictIds: new Set(['1']) })
    expect(screen.getByText('Se cruza con otra cita')).toBeTruthy()
    expect(container.querySelectorAll('[data-slot="now-line"]')).toHaveLength(1)
    expect(within(screen.getByRole('region', { name: /sábado/i })).getAllByText('', { selector: '[data-slot="now-line"]' })).toHaveLength(1)
  })
})
