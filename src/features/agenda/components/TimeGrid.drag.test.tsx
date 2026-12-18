// @vitest-environment jsdom
// El gesto de arrastrar lo pone dnd-kit (verificado en un navegador real, con mouse y con toque). Aquí se prueba lo nuestro:
// qué hace la grilla con lo que dnd-kit le cuenta. Se captura el DndContext y se le entregan los eventos a mano.
import { act, cleanup, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { PX_PER_MINUTE } from '../utils/timeGrid'
import { DEFAULT_HOURS } from '../utils/workingHours'
import { appointment, NOW_ISO } from './fixtures.test-util'
import { TimeGrid } from './TimeGrid'

type Captured = {
  modifiers: ((args: { transform: { x: number; y: number; scaleX: number; scaleY: number }; active: { data: { current: unknown } } | null }) => { x: number; y: number })[]
  onDragMove: (event: unknown) => void
  onDragEnd: (event: unknown) => void
  onDragCancel: () => void
  collisionDetection: unknown
}
const { dnd } = vi.hoisted(() => ({ dnd: { props: null as unknown } }))
vi.mock('@dnd-kit/core', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@dnd-kit/core')>()
  return { ...actual, DndContext: (props: object) => { dnd.props = props; return <actual.DndContext {...props} /> } }
})
const ctx = () => dnd.props as Captured

const hours = DEFAULT_HOURS.map((d) => ({ ...d, open: '09:00', close: '18:00' }))
const dates = ['2026-11-28', '2026-11-29']
const control = appointment({ id: 'a-1', title: 'Control' }) // 28-nov 10:00–10:45
const dragData = { appointment: control, startMinute: 600 }
const px = (minutes: number) => minutes * PX_PER_MINUTE
const onMove = vi.fn()

const grid = (over: Record<string, unknown> = {}) =>
  render(
    <TimeGrid
      dates={dates} hours={hours} appointments={[control]} today="2026-11-28" nowTime="08:00" locale="es-CL" onCreateAt={vi.fn()} onMove={onMove}
      conflictIds={new Set()} canEdit now={new Date(NOW_ISO)} onEdit={vi.fn()} onStatus={vi.fn()} onDelete={vi.fn()} {...over}
    />,
  )
const end = (deltaY: number, overId: string | null) => act(() => ctx().onDragEnd({ active: { data: { current: dragData } }, over: overId ? { id: overId } : null, delta: { x: 0, y: deltaY } }))

beforeEach(() => onMove.mockClear())
afterEach(cleanup)

describe('TimeGrid · soltar una cita', () => {
  it('en otra hora del mismo día: avisa con la cita, el día y la hora nuevos', () => {
    grid()
    end(px(60), '2026-11-28')
    expect(onMove).toHaveBeenCalledWith(control, '2026-11-28', '11:00')
  })
  it('en otro día: avisa con ese día, y la hora se ajusta al cuarto de hora', () => {
    grid()
    end(px(37), '2026-11-29') // 10:37 → 10:30
    expect(onMove).toHaveBeenCalledWith(control, '2026-11-29', '10:30')
  })
  it('en el mismo lugar no avisa de nada', () => {
    grid()
    end(px(2), '2026-11-28')
    expect(onMove).not.toHaveBeenCalled()
  })
  it('fuera de las columnas se cancela', () => {
    grid()
    end(px(120), null)
    expect(onMove).not.toHaveBeenCalled()
  })
  it('un evento sin datos de cita (algo ajeno a la grilla) se ignora', () => {
    grid()
    act(() => ctx().onDragEnd({ active: { data: { current: undefined } }, over: { id: '2026-11-28' }, delta: { x: 0, y: 100 } }))
    expect(onMove).not.toHaveBeenCalled()
  })
  it('no puede dejar una cita fuera de la grilla: se queda en el último cuarto de hora', () => {
    grid()
    end(px(100000), '2026-11-28')
    expect(onMove).toHaveBeenCalledWith(control, '2026-11-28', '17:45')
  })
})

describe('TimeGrid · mientras se arrastra', () => {
  it('la cita salta de cuarto en cuarto de hora, no se desliza libremente', () => {
    grid()
    const [snap] = ctx().modifiers
    const moved = snap({ transform: { x: 40, y: px(22), scaleX: 1, scaleY: 1 }, active: { data: { current: dragData } } })
    expect(moved.x).toBe(40) // de lado se mueve libre
    expect(moved.y).toBeCloseTo(px(15)) // 10:22 → 10:15
  })
  it('algo que no es una cita se deja pasar tal cual', () => {
    grid()
    const t = { x: 1, y: 2, scaleX: 1, scaleY: 1 }
    expect(ctx().modifiers[0]({ transform: t, active: { data: { current: undefined } } })).toEqual(t)
  })
  it('el bloque muestra la hora a la que quedaría, y la vuelve a su hora si se cancela', () => {
    grid()
    act(() => ctx().onDragMove({ active: { data: { current: dragData } }, delta: { x: 0, y: px(60) } }))
    expect(screen.getByRole('button', { name: 'Acciones de la cita Control' }).textContent).toContain('11:00–11:45')
    act(() => ctx().onDragCancel())
    expect(screen.getByRole('button', { name: 'Acciones de la cita Control' }).textContent).toContain('10:00–10:45')
  })
  it('al soltar deja de mostrar la hora provisional', () => {
    grid()
    act(() => ctx().onDragMove({ active: { data: { current: dragData } }, delta: { x: 0, y: px(60) } }))
    end(px(60), '2026-11-28')
    expect(screen.getByRole('button', { name: 'Acciones de la cita Control' }).textContent).toContain('10:00–10:45')
  })
  it('el destino es la columna bajo el puntero (no la más cercana)', async () => {
    grid()
    const { pointerWithin } = await import('@dnd-kit/core')
    expect(ctx().collisionDetection).toBe(pointerWithin)
  })
})
