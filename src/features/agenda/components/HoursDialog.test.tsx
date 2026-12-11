// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import toast from 'react-hot-toast'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { saveAgendaHoursAction } from '../action/agenda-action'
import type { AgendaDayHours } from '../types/agenda'
import { DEFAULT_HOURS } from '../utils/workingHours'
import { HoursDialog } from './HoursDialog'
import { ORG } from './fixtures.test-util'

vi.mock('../action/agenda-action', () => ({ saveAgendaHoursAction: vi.fn() }))
vi.mock('react-hot-toast', () => ({ default: { success: vi.fn(), error: vi.fn() } }))

const save = vi.mocked(saveAgendaHoursAction)
const week = (over: Record<number, Partial<AgendaDayHours>> = {}): AgendaDayHours[] => DEFAULT_HOURS.map((d) => ({ ...d, open: '09:00', close: '18:00', ...over[d.weekday] }))

const setup = (hours = week()) => {
  const onChanged = vi.fn()
  const onOpenChange = vi.fn()
  const view = render(<HoursDialog open onOpenChange={onOpenChange} organizationId={ORG} hours={hours} onChanged={onChanged} />)
  return { onChanged, onOpenChange, ...view }
}
const row = (day: string) => screen.getByText(day).closest('li')!
const time = (label: string) => screen.getByLabelText(label) as HTMLSelectElement
const optionsOf = (label: string) => Array.from(time(label).options).map((o) => o.value)
const submit = (user: ReturnType<typeof userEvent.setup>) => user.click(screen.getByRole('button', { name: 'Guardar horario' }))

beforeEach(() => {
  save.mockReset().mockResolvedValue({ error: '', success: 'Horario guardado', hours: week() })
  vi.mocked(toast.success).mockClear()
})
afterEach(cleanup)

describe('HoursDialog · lectura', () => {
  it('muestra los 7 días en orden, con su apertura y cierre', () => {
    setup()
    const items = within(screen.getByRole('list', { name: 'Horario por día' })).getAllByRole('listitem')
    expect(items.map((li) => li.textContent?.slice(0, 5))).toEqual(['Lunes', 'Marte', 'Miérc', 'Jueve', 'Viern', 'Sábad', 'Domin'])
    expect(time('Apertura del lunes').value).toBe('09:00')
    expect(time('Cierre del lunes').value).toBe('18:00')
  })

  it('un día cerrado se ve "Cerrado" y no muestra horas', () => {
    setup(week({ 7: { closed: true } }))
    expect(within(row('Domingo')).getByText('Cerrado')).toBeTruthy()
    expect(screen.queryByLabelText('Apertura del domingo')).toBeNull()
    expect(screen.getByRole('switch', { name: 'Domingo abierto' }).getAttribute('aria-checked')).toBe('false')
    expect(screen.getByRole('switch', { name: 'Lunes abierto' }).getAttribute('aria-checked')).toBe('true')
  })
})

describe('HoursDialog · horas', () => {
  it('las horas van de 15 en 15 minutos: se abre de 00:00 a 23:45 y se cierra de 00:15 a 24:00', () => {
    setup()
    const open = optionsOf('Apertura del lunes')
    const close = optionsOf('Cierre del lunes')
    expect(open).toHaveLength(96)
    expect([open[0], open[1], open[95]]).toEqual(['00:00', '00:15', '23:45'])
    expect(close).toHaveLength(96)
    expect([close[0], close[95]]).toEqual(['00:15', '24:00'])
    expect(open).not.toContain('24:00')
    expect(close).not.toContain('00:00')
  })

  it('un valor guardado fuera de la lista se conserva en vez de cambiarse sin avisar', () => {
    setup(week({ 2: { open: '09:10' } }))
    expect(time('Apertura del martes').value).toBe('09:10')
    expect(optionsOf('Apertura del martes')).toContain('09:10')
  })
})

describe('HoursDialog · guardar', () => {
  it('envía los 7 días con los cambios, avisa, refresca y cierra', async () => {
    const user = userEvent.setup()
    const { onChanged, onOpenChange } = setup()
    fireEvent.change(time('Apertura del sábado'), { target: { value: '10:00' } })
    fireEvent.change(time('Cierre del sábado'), { target: { value: '14:00' } })
    await user.click(screen.getByRole('switch', { name: 'Domingo abierto' }))
    await submit(user)

    await waitFor(() => expect(save).toHaveBeenCalledTimes(1))
    const { organizationId, days } = save.mock.calls[0][0]
    expect(organizationId).toBe(ORG)
    expect(days).toHaveLength(7)
    expect(days[5]).toEqual({ weekday: 6, closed: false, open: '10:00', close: '14:00' })
    expect(days[6]).toMatchObject({ weekday: 7, closed: true })
    expect(days[0]).toEqual({ weekday: 1, closed: false, open: '09:00', close: '18:00' })
    await waitFor(() => expect(onChanged).toHaveBeenCalledTimes(1))
    expect(toast.success).toHaveBeenCalledWith('Horario guardado')
    expect(onOpenChange).toHaveBeenCalledWith(false)
  })

  it('si el servidor rechaza el horario, muestra el motivo, no cierra y conserva lo escrito', async () => {
    save.mockResolvedValue({ error: 'La hora de cierre debe ser posterior a la de apertura', success: '', hours: null })
    const user = userEvent.setup()
    const { onChanged, onOpenChange } = setup()
    fireEvent.change(time('Cierre del lunes'), { target: { value: '08:00' } })
    await submit(user)

    expect((await screen.findByRole('alert')).textContent).toBe('La hora de cierre debe ser posterior a la de apertura')
    expect(onChanged).not.toHaveBeenCalled()
    expect(onOpenChange).not.toHaveBeenCalled()
    expect(time('Cierre del lunes').value).toBe('08:00')
  })

  it('al corregir el horario desaparece el error anterior', async () => {
    save.mockResolvedValue({ error: 'Deja al menos un día abierto', success: '', hours: null })
    const user = userEvent.setup()
    setup()
    await submit(user)
    await screen.findByRole('alert')
    fireEvent.change(time('Cierre del lunes'), { target: { value: '19:00' } })
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('"Cancelar" cierra sin guardar', async () => {
    const user = userEvent.setup()
    const { onOpenChange } = setup()
    await user.click(screen.getByRole('button', { name: 'Cancelar' }))
    expect(onOpenChange).toHaveBeenCalledWith(false)
    expect(save).not.toHaveBeenCalled()
  })

  it('mientras guarda el botón queda deshabilitado, para no enviar dos veces', async () => {
    let finish: (value: Awaited<ReturnType<typeof saveAgendaHoursAction>>) => void = () => {}
    save.mockReturnValue(new Promise((resolve) => (finish = resolve)))
    const user = userEvent.setup()
    setup()
    await submit(user)
    expect((screen.getByRole('button', { name: 'Guardar horario' }) as HTMLButtonElement).disabled).toBe(true)
    finish({ error: '', success: 'Horario guardado', hours: week() })
    await waitFor(() => expect((screen.getByRole('button', { name: 'Guardar horario' }) as HTMLButtonElement).disabled).toBe(false))
  })
})

describe('HoursDialog · copiar el lunes', () => {
  it('copia el horario del lunes a martes–viernes y no toca sábado ni domingo', async () => {
    const user = userEvent.setup()
    setup(week({ 1: { open: '07:30', close: '15:00' }, 6: { open: '10:00', close: '13:00' } }))
    await user.click(screen.getByRole('button', { name: /Copiar el horario del lunes/ }))
    for (const day of ['martes', 'miércoles', 'jueves', 'viernes']) {
      expect(time(`Apertura del ${day}`).value).toBe('07:30')
      expect(time(`Cierre del ${day}`).value).toBe('15:00')
    }
    expect(time('Apertura del sábado').value).toBe('10:00')
    await submit(user)
    await waitFor(() => expect(save).toHaveBeenCalled())
    expect(save.mock.calls[0][0].days.map((d) => d.open)).toEqual(['07:30', '07:30', '07:30', '07:30', '07:30', '10:00', '09:00'])
  })

  it('si el lunes está cerrado, cierra también martes–viernes', async () => {
    const user = userEvent.setup()
    setup(week({ 1: { closed: true } }))
    await user.click(screen.getByRole('button', { name: /Copiar el horario del lunes/ }))
    expect(screen.getByRole('switch', { name: 'Viernes abierto' }).getAttribute('aria-checked')).toBe('false')
    expect(screen.getByRole('switch', { name: 'Sábado abierto' }).getAttribute('aria-checked')).toBe('true')
  })
})

describe('HoursDialog · reabrir', () => {
  it('lo que se editó y no se guardó se descarta al reabrir: parte del horario guardado', () => {
    const { rerender, onChanged } = setup()
    fireEvent.change(time('Apertura del lunes'), { target: { value: '12:00' } })
    rerender(<HoursDialog open={false} onOpenChange={vi.fn()} organizationId={ORG} hours={week()} onChanged={onChanged} />)
    rerender(<HoursDialog open onOpenChange={vi.fn()} organizationId={ORG} hours={week()} onChanged={onChanged} />)
    expect(time('Apertura del lunes').value).toBe('09:00')
  })
})
