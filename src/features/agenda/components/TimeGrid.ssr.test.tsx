// @vitest-environment jsdom
// dnd-kit pone ids con un contador global. Si el HTML del servidor y el del navegador llevan ids distintos, React avisa de
// un error de hidratación. Se simula lo que pasa en el servidor: dibujar la misma grilla en peticiones sucesivas.
import { renderToString } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { DEFAULT_HOURS } from '../utils/workingHours'
import { appointment, NOW_ISO } from './fixtures.test-util'
import { TimeGrid } from './TimeGrid'

const html = () =>
  renderToString(
    <TimeGrid
      dates={['2026-11-28']} hours={DEFAULT_HOURS} appointments={[appointment({ title: 'Control' })]} today="2026-11-28" nowTime="08:00" locale="es-CL"
      onCreateAt={vi.fn()} onMove={vi.fn()} conflictIds={new Set()} canEdit now={new Date(NOW_ISO)} onEdit={vi.fn()} onStatus={vi.fn()} onDelete={vi.fn()}
    />,
  )
const describedBy = (markup: string) => [...markup.matchAll(/aria-describedby="([^"]+)"/g)].map((m) => m[1])

describe('TimeGrid · render en el servidor', () => {
  it('dibujada varias veces seguidas, lleva siempre el mismo id (si no, la hidratación falla)', () => {
    const [first, second, third] = [describedBy(html()), describedBy(html()), describedBy(html())]
    expect(first).toHaveLength(1) // la descripción que dnd-kit asocia a la cita arrastrable
    expect(second).toEqual(first)
    expect(third).toEqual(first)
  })

  it('el id no sale del contador global de dnd-kit (DndDescribedBy-0, -1, -2…), que cambia en cada petición', () => {
    expect(describedBy(html())[0]).not.toMatch(/^DndDescribedBy-\d+$/)
  })
})
