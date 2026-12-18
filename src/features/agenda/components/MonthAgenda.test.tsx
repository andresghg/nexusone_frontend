// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { monthGridDates } from '../utils/agendaRange'
import { countLabel, MAX_CHIPS_PER_DAY, MonthAgenda } from './MonthAgenda'
import { appointment, NOW_ISO } from './fixtures.test-util'

afterEach(cleanup)

const DATES = monthGridDates('2026-11-15') // 26 oct – 6 dic: 42 días
const handlers = (over: Record<string, unknown> = {}) => ({ conflictIds: new Set<string>(), canEdit: true, now: new Date(NOW_ISO), onEdit: vi.fn(), onStatus: vi.fn(), onDelete: vi.fn(), ...over })

const month = (appointments = [appointment()], over: Record<string, unknown> = {}) => {
  const onCreate = vi.fn()
  const view = render(
    <MonthAgenda dates={DATES} monthDate="2026-11-15" initialSelected="2026-11-28" appointments={appointments} today="2026-11-28" locale="es-CL" dayHref={(d) => `/agenda?fecha=${d}`} onCreate={onCreate} {...handlers(over)} />,
  )
  return { onCreate, ...view }
}
const wide = () => within(screen.getByRole('list', { name: 'Calendario del mes' }))
const compact = () => within(screen.getByRole('list', { name: /elige un día/ }))
const dayLink = (name: RegExp) => wide().getByRole('link', { name })

describe('MonthAgenda · grilla de pantalla ancha', () => {
  it('muestra una celda por cada fecha de la grilla, incluidos los días de los meses vecinos', () => {
    month()
    expect(wide().getAllByRole('listitem')).toHaveLength(42)
    expect(wide().getAllByRole('link')).toHaveLength(42)
    expect(dayLink(/lunes.*26 de octubre/i)).toBeTruthy()
    expect(dayLink(/domingo.*6 de diciembre/i)).toBeTruthy()
  })

  it('cada día es un único enlace a su vista del día', () => {
    month()
    expect(dayLink(/martes.*24 de noviembre/i).getAttribute('href')).toBe('/agenda?fecha=2026-11-24')
    expect(dayLink(/viernes.*1 de diciembre|martes.*1 de diciembre/i).getAttribute('href')).toBe('/agenda?fecha=2026-12-01')
  })

  it('el nombre del enlace dice cuántas citas hay; el día de hoy se marca', () => {
    month([appointment({ id: '1' }), appointment({ id: '2', startTime: '11:00' })])
    const today = dayLink(/sábado.*28 de noviembre/i)
    expect(today.getAttribute('aria-label')).toMatch(/2 citas/)
    expect(today.getAttribute('aria-label')).toMatch(/hoy$/)
    expect(today.getAttribute('aria-current')).toBe('date')
    expect(dayLink(/domingo.*29 de noviembre/i).getAttribute('aria-label')).toMatch(/sin citas/)
    expect(dayLink(/domingo.*29 de noviembre/i).getAttribute('aria-current')).toBeNull()
  })

  it('escribe la hora y el título de las citas del día, en orden de hora', () => {
    month([appointment({ id: '2', title: 'Segunda', startTime: '11:00', startsAt: '2026-11-28T14:00:00.000Z' }), appointment({ id: '1', title: 'Primera' })])
    const cell = wide().getByText('Primera').closest('li[class*="relative"]') as HTMLElement
    const chips = Array.from(cell.querySelectorAll('ul li')).map((li) => li.textContent)
    expect(chips).toEqual(['10:00Primera', '11:00Segunda'])
  })

  it(`muestra hasta ${MAX_CHIPS_PER_DAY} citas por día y resume el resto`, () => {
    const many = Array.from({ length: 5 }, (_, i) => appointment({ id: `a${i}`, title: `Cita ${i}`, startsAt: `2026-11-28T1${i}:00:00.000Z`, startTime: `0${7 + i}:00` }))
    month(many)
    expect(wide().getAllByText(/^Cita \d$/)).toHaveLength(MAX_CHIPS_PER_DAY)
    expect(wide().getByText('+2 más')).toBeTruthy()
    expect(dayLink(/sábado.*28 de noviembre/i).getAttribute('aria-label')).toMatch(/5 citas/)
  })

  it('con exactamente el máximo de citas no aparece "más"', () => {
    month(Array.from({ length: MAX_CHIPS_PER_DAY }, (_, i) => appointment({ id: `a${i}`, title: `Cita ${i}` })))
    expect(wide().queryByText(/más$/)).toBeNull()
  })

  it('una cancelada no cuenta como cita, pero se ve tachada y se avisa', () => {
    month([appointment({ id: '1', title: 'Viva' }), appointment({ id: '2', title: 'Anulada', status: 'canceled' })])
    expect(dayLink(/sábado.*28 de noviembre/i).getAttribute('aria-label')).toMatch(/1 cita, 1 cancelada/)
    expect(wide().getByText('Anulada').parentElement?.className).toContain('line-through')
    expect(wide().getByText('Viva').parentElement?.className).not.toContain('line-through')
  })

  it('avisa las citas que se cruzan, en el nombre del día', () => {
    month([appointment({ id: '1' }), appointment({ id: '2', date: '2026-11-24' })], { conflictIds: new Set(['1']) })
    expect(dayLink(/sábado.*28 de noviembre/i).getAttribute('aria-label')).toMatch(/hay citas que se cruzan/)
    expect(dayLink(/martes.*24 de noviembre/i).getAttribute('aria-label')).not.toMatch(/cruzan/)
  })

  it('una cita se ubica solo en el día en que empieza, aunque termine después de medianoche', () => {
    month([appointment({ id: '1', title: 'Nocturna', date: '2026-11-28', startTime: '23:30', endTime: '00:30', startsAt: '2026-11-29T02:30:00.000Z', endsAt: '2026-11-29T03:30:00.000Z' })])
    expect(wide().getAllByText('Nocturna')).toHaveLength(1)
    expect(dayLink(/sábado.*28 de noviembre/i).getAttribute('aria-label')).toMatch(/1 cita/)
    expect(dayLink(/domingo.*29 de noviembre/i).getAttribute('aria-label')).toMatch(/sin citas/)
  })

  it('una cita fuera de la grilla no se muestra', () => {
    month([appointment({ id: '1', title: 'Lejana', date: '2027-03-15' })])
    expect(wide().queryByText('Lejana')).toBeNull()
  })

  it('los días de otros meses van atenuados y los del mes no', () => {
    month()
    const cell = (name: RegExp) => dayLink(name).closest('li') as HTMLElement
    expect(cell(/lunes.*26 de octubre/i).hasAttribute('data-outside-month')).toBe(true)
    expect(cell(/martes.*1 de diciembre|viernes.*1 de diciembre/i).hasAttribute('data-outside-month')).toBe(true)
    expect(cell(/martes.*24 de noviembre/i).hasAttribute('data-outside-month')).toBe(false)
    expect(cell(/domingo.*1 de noviembre/i).hasAttribute('data-outside-month')).toBe(false) // el día 1 es del mes
  })
})

describe('MonthAgenda · calendario compacto (móvil)', () => {
  it('un botón por día, con el seleccionado marcado', () => {
    month()
    expect(compact().getAllByRole('button')).toHaveLength(42)
    expect(compact().getByRole('button', { name: /sábado.*28 de noviembre/i }).getAttribute('aria-pressed')).toBe('true')
    expect(compact().getByRole('button', { name: /domingo.*29 de noviembre/i }).getAttribute('aria-pressed')).toBe('false')
    expect(compact().getAllByRole('button', { pressed: true })).toHaveLength(1)
  })

  it('muestra debajo las citas del día seleccionado y no las de otros días', () => {
    month([appointment({ id: '1', title: 'De hoy' }), appointment({ id: '2', title: 'Del martes', date: '2026-11-24' })])
    const section = within(screen.getByRole('region', { name: /Citas del sábado.*28 de noviembre/i }))
    expect(section.getByText('De hoy')).toBeTruthy()
    expect(section.queryByText('Del martes')).toBeNull()
  })

  it('al elegir otro día cambia la lista, y solo uno queda seleccionado', () => {
    month([appointment({ id: '1', title: 'De hoy' }), appointment({ id: '2', title: 'Del martes', date: '2026-11-24' })])
    fireEvent.click(compact().getByRole('button', { name: /martes.*24 de noviembre/i }))
    const section = within(screen.getByRole('region', { name: /Citas del martes.*24 de noviembre/i }))
    expect(section.getByText('Del martes')).toBeTruthy()
    expect(section.queryByText('De hoy')).toBeNull()
    expect(compact().getAllByRole('button', { pressed: true })).toHaveLength(1)
    expect(compact().getByRole('button', { name: /sábado.*28 de noviembre/i }).getAttribute('aria-pressed')).toBe('false')
  })

  it('el día elegido ofrece abrir su vista del día', () => {
    month()
    fireEvent.click(compact().getByRole('button', { name: /martes.*24 de noviembre/i }))
    expect(screen.getByRole('link', { name: 'Abrir el día' }).getAttribute('href')).toBe('/agenda?fecha=2026-11-24')
  })

  it('un día sin citas permite agendar en esa fecha', () => {
    const { onCreate } = month()
    fireEvent.click(compact().getByRole('button', { name: /martes.*24 de noviembre/i }))
    fireEvent.click(screen.getByRole('button', { name: /Agendar una cita/ }))
    expect(onCreate).toHaveBeenCalledTimes(1)
    expect(onCreate).toHaveBeenCalledWith('2026-11-24')
  })

  it('sin permiso para modificar no ofrece agendar', () => {
    month([], { canEdit: false })
    expect(screen.getByText('No hay citas este día')).toBeTruthy()
    expect(screen.queryByRole('button', { name: /Agendar/ })).toBeNull()
  })

  it('si cambia el mes y la fecha elegida ya no está en la grilla, vuelve a la que corresponde', () => {
    const { rerender } = month()
    fireEvent.click(compact().getByRole('button', { name: /martes.*24 de noviembre/i }))
    rerender(
      <MonthAgenda dates={monthGridDates('2026-12-01')} monthDate="2026-12-01" initialSelected="2026-12-01" appointments={[]} today="2026-11-28" locale="es-CL" dayHref={(d) => `/agenda?fecha=${d}`} onCreate={vi.fn()} {...handlers()} />,
    )
    expect(screen.getByRole('region', { name: /Citas del.*1 de diciembre/i })).toBeTruthy()
    expect(compact().getAllByRole('button', { pressed: true })).toHaveLength(1)
  })

  it('el número de citas del botón no cuenta las canceladas', () => {
    month([appointment({ id: '1' }), appointment({ id: '2', status: 'canceled' })])
    expect(compact().getByRole('button', { name: /sábado.*28 de noviembre/i }).textContent).toBe('281')
  })
})

describe('countLabel', () => {
  const a = (id: string, status: 'scheduled' | 'canceled' | 'completed' = 'scheduled') => appointment({ id, status })
  it.each([
    [[], 'sin citas'],
    [[a('1')], '1 cita'],
    [[a('1'), a('2')], '2 citas'],
    [[a('1', 'completed')], '1 cita'],
    [[a('1', 'canceled')], 'sin citas, 1 cancelada'],
    [[a('1'), a('2', 'canceled'), a('3', 'canceled')], '1 cita, 2 canceladas'],
  ])('%j → %s', (items, expected) => {
    expect(countLabel(items)).toBe(expected)
  })

  it('suma el aviso de cruce solo si alguna cita del día se cruza', () => {
    expect(countLabel([a('1'), a('2')], new Set(['2']))).toBe('2 citas, hay citas que se cruzan')
    expect(countLabel([a('1')], new Set(['9']))).toBe('1 cita')
  })
})

describe('MonthAgenda · colores con significado', () => {
  const chip = (title: string) => wide().getByText(title).closest('li') as HTMLElement

  it('el día de hoy lleva el acento, en la grilla ancha y en el calendario compacto; los demás no', () => {
    month()
    expect(within(dayLink(/sábado.*28 de noviembre/i)).getByText('28').className).toContain('bg-sky-700')
    expect(within(dayLink(/viernes.*27 de noviembre/i)).getByText('27').className).not.toContain('sky')
    const mini = compact().getAllByRole('button').find((b) => /28 de noviembre/i.test(b.getAttribute('aria-label') ?? ''))!
    expect(within(mini).getByText('28').className).toContain('bg-sky-700')
  })

  it('una cita atendida va en verde, una ausente en naranja y una cancelada en rojo y tachada', () => {
    month([
      appointment({ id: '1', title: 'Atendida Z', status: 'completed' }),
      appointment({ id: '2', title: 'Ausente Z', status: 'no_show', startTime: '11:00' }),
      appointment({ id: '3', title: 'Cancelada Z', status: 'canceled', startTime: '12:00' }),
    ])
    expect(chip('Atendida Z').className).toContain('text-green-700')
    expect(chip('Ausente Z').className).toContain('text-orange-700')
    expect(chip('Cancelada Z').className).toContain('text-red-700')
    expect(chip('Cancelada Z').className).toContain('line-through')
  })

  it('una pendiente conserva el texto normal, sin color de estado', () => {
    month([appointment({ title: 'Pendiente Z' })])
    expect(chip('Pendiente Z').className).not.toMatch(/text-(green|orange|red)-/)
  })

  it('en los días de otro mes todo se atenúa: ni el estado se colorea', () => {
    month([appointment({ title: 'Del mes pasado', status: 'completed', date: '2026-10-28' })])
    expect(chip('Del mes pasado').className).toContain('text-muted-foreground')
    expect(chip('Del mes pasado').className).not.toContain('green')
  })
})
