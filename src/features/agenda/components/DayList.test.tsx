// @vitest-environment jsdom
import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { DayList } from './DayList'
import { appointment, NOW_ISO } from './fixtures.test-util'

afterEach(cleanup)
const handlers = (over: Record<string, unknown> = {}) => ({ conflictIds: new Set<string>(), canEdit: true, now: new Date(NOW_ISO), onEdit: vi.fn(), onStatus: vi.fn(), onDelete: vi.fn(), ...over })

describe('DayList', () => {
  it('lista las citas en el orden recibido', () => {
    render(<DayList appointments={[appointment({ id: '1', title: 'Primera' }), appointment({ id: '2', title: 'Segunda', startTime: '11:00' })]} onCreate={vi.fn()} {...handlers()} />)
    const items = within(screen.getByRole('list', { name: 'Citas del día' })).getAllByRole('listitem')
    expect(items.map((li) => within(li).getByRole('article').getAttribute('aria-label'))).toEqual(['10:00, Primera', '11:00, Segunda'])
  })

  it('marca como cruzadas solo las citas indicadas', () => {
    render(<DayList appointments={[appointment({ id: '1', title: 'A' }), appointment({ id: '2', title: 'B' })]} onCreate={vi.fn()} {...handlers({ conflictIds: new Set(['2']) })} />)
    expect(screen.getAllByText('Se cruza con otra cita')).toHaveLength(1)
    expect(within(screen.getByRole('article', { name: '10:00, B' })).getByText('Se cruza con otra cita')).toBeTruthy()
  })

  it('un día sin citas lo dice y permite agendar', async () => {
    const onCreate = vi.fn()
    render(<DayList appointments={[]} onCreate={onCreate} {...handlers()} />)
    expect(screen.getByText('No hay citas este día')).toBeTruthy()
    await userEvent.click(screen.getByRole('button', { name: /Agendar una cita/ }))
    expect(onCreate).toHaveBeenCalledTimes(1)
  })

  it('un día sin citas, sin permiso para modificar, no ofrece agendar', () => {
    render(<DayList appointments={[]} onCreate={vi.fn()} {...handlers({ canEdit: false })} />)
    expect(screen.getByText('No hay citas este día')).toBeTruthy()
    expect(screen.queryByRole('button', { name: /Agendar/ })).toBeNull()
  })
})

