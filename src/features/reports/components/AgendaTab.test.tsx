// @vitest-environment jsdom
import { cleanup, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { AgendaTab } from './AgendaTab'
import { agendaReport } from './fixtures.test-util'

afterEach(cleanup)

const list = (name: string) => within(screen.getByRole('list', { name })).getAllByRole('listitem')
const kpi = (label: string) => screen.getByText(label).closest('div')!

describe('AgendaTab · resumen', () => {
  it('muestra las citas, la asistencia, la cancelación y el tiempo agendado', () => {
    render(<AgendaTab report={agendaReport()} />)
    expect(kpi('Citas').textContent).toContain('11')
    expect(kpi('Citas').textContent).toContain('5 atendidas · 1 no asistió · 2 canceladas')
    expect(kpi('Asistencia').textContent).toContain('83,3 %')
    expect(kpi('Cancelación').textContent).toContain('18,2 %')
    expect(kpi('Cancelación').textContent).toContain('2 citas canceladas de 11')
    expect(kpi('Tiempo agendado').textContent).toContain('6 h 30 min')
    expect(kpi('Tiempo agendado').textContent).toContain('Atendido: 4 h')
  })

  it('sin citas cerradas no inventa un porcentaje de asistencia', () => {
    render(<AgendaTab report={agendaReport({ totals: { ...agendaReport().totals, attendanceRate: null } })} />)
    expect(kpi('Asistencia').textContent).toContain('—')
    expect(kpi('Asistencia').textContent).toContain('Aún no hay citas cerradas')
  })

  it('con citas sin cerrar avisa cuántas son y qué hacer', () => {
    render(<AgendaTab report={agendaReport()} />)
    const note = screen.getByRole('note')
    expect(note.textContent).toContain('3 citas')
    expect(note.textContent).toContain('sin cerrar')
  })

  it('sin citas pendientes no muestra ese aviso', () => {
    const report = agendaReport({ totals: { ...agendaReport().totals, scheduled: 0, total: 8 } })
    render(<AgendaTab report={report} />)
    expect(screen.queryByRole('note')).toBeNull()
  })

  it('con una sola cita pendiente lo dice en singular', () => {
    render(<AgendaTab report={agendaReport({ totals: { ...agendaReport().totals, scheduled: 1 } })} />)
    expect(screen.getByRole('note').textContent).toContain('1 cita')
    expect(screen.getByRole('note').textContent).not.toContain('1 citas')
  })
})

describe('AgendaTab · estado y períodos', () => {
  it('el estado de las citas va escrito con su cantidad y su porcentaje, no solo en color', () => {
    render(<AgendaTab report={agendaReport()} />)
    const section = screen.getByRole('region', { name: 'Estado de las citas' })
    expect(within(section).getByText('Atendidas').closest('li')!.textContent).toContain('5 · 45,5 %')
    expect(within(section).getByText('No asistió').closest('li')!.textContent).toContain('1 · 9,1 %')
    expect(within(section).getByText('Canceladas').closest('li')!.textContent).toContain('2 · 18,2 %')
    expect(within(section).getByText('Pendientes').closest('li')!.textContent).toContain('3 · 27,3 %')
    expect(within(section).getByRole('img', { name: 'Estado de las 11 citas' })).toBeTruthy()
  })

  it('las citas por día incluyen los días sin citas, con su texto para lectores de pantalla', () => {
    render(<AgendaTab report={agendaReport()} />)
    const days = list('Citas por día')
    expect(days).toHaveLength(4)
    expect(days[0].textContent).toContain('5 citas')
    expect(days[1].textContent).toContain('0 citas')
    expect(days[3].textContent).toContain('1 cita')
    expect(days[3].textContent).not.toContain('1 citas')
  })

  it('las barras son proporcionales al día con más citas, y un día vacío queda casi plano', () => {
    render(<AgendaTab report={agendaReport()} />)
    const heights = list('Citas por día').map((day) => (day.querySelector('[aria-hidden]') as HTMLElement).style.height)
    expect(heights).toEqual(['100%', '2px', '100%', '20%'])
  })

  it('en rangos largos habla de meses', () => {
    const report = agendaReport({
      granularity: 'month',
      range: { from: '2026-09-01', to: '2026-11-23' },
      points: [
        { bucket: '2026-09', total: 2, scheduled: 0, completed: 2, canceled: 0, noShow: 0 },
        { bucket: '2026-10', total: 9, scheduled: 0, completed: 9, canceled: 0, noShow: 0 },
      ],
    })
    render(<AgendaTab report={report} />)
    expect(screen.getByRole('heading', { name: 'Citas por mes' })).toBeTruthy()
    expect(list('Citas por mes')).toHaveLength(2)
  })
})

describe('AgendaTab · profesionales, días y horas', () => {
  it('lista a cada profesional con sus estados, su asistencia y su tiempo agendado', () => {
    render(<AgendaTab report={agendaReport()} />)
    const rows = list('Citas por profesional')
    expect(rows).toHaveLength(3)
    expect(rows[0].textContent).toContain('Ana')
    expect(rows[0].textContent).toContain('4 atendidas · 1 no asistió · 1 canceladas · 1 pendientes')
    expect(rows[0].textContent).toContain('7 citas')
    expect(rows[0].textContent).toContain('80 % de asistencia · 4 h 30 min')
  })

  it('un nombre con HTML se muestra como texto', () => {
    render(<AgendaTab report={agendaReport()} />)
    expect(list('Citas por profesional')[1].textContent).toContain('Beto <b>Soto</b>')
    expect(document.querySelector('b')).toBeNull()
  })

  it('quien no tiene citas cerradas lo dice', () => {
    render(<AgendaTab report={agendaReport()} />)
    expect(list('Citas por profesional')[2].textContent).toContain('Sin citas cerradas')
  })

  it('muestra los siete días de la semana, de lunes a domingo, con su nombre', () => {
    render(<AgendaTab report={agendaReport()} />)
    const rows = list('Citas por día de la semana')
    expect(rows.map((row) => row.textContent?.replace(/\d+ citas?/, '').trim())).toEqual(['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'])
    expect(rows[4].textContent).toContain('5 citas')
    expect(rows[1].textContent).toContain('0 citas')
  })

  it('muestra solo las horas con citas', () => {
    render(<AgendaTab report={agendaReport()} />)
    const rows = list('Citas por hora de inicio')
    expect(rows.map((row) => row.textContent)).toEqual(['09:003 citas', '10:004 citas', '15:002 citas'])
  })
})

describe('AgendaTab · sin citas', () => {
  it('explica que no hay citas en vez de mostrar gráficos vacíos', () => {
    const empty = agendaReport({ totals: { total: 0, scheduled: 0, completed: 0, canceled: 0, noShow: 0, attendanceRate: null, cancellationRate: 0, bookedMinutes: 0, completedMinutes: 0 } })
    render(<AgendaTab report={empty} />)
    expect(screen.getByText('Sin citas en este período')).toBeTruthy()
    expect(screen.queryByRole('list', { name: 'Citas por profesional' })).toBeNull()
  })
})
