// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import toast from 'react-hot-toast'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { listRemindersAction, markReminderSentAction, saveReminderTemplateAction, unmarkReminderSentAction } from '../action/agenda-action'
import type { ReminderItem, ReminderList } from '../types/agenda'
import { DEFAULT_REMINDER_TEMPLATE } from '../utils/reminderTemplate'
import { RemindersDialog } from './RemindersDialog'
import { ORG } from './fixtures.test-util'

vi.mock('../action/agenda-action', () => ({
  listRemindersAction: vi.fn(), markReminderSentAction: vi.fn(), unmarkReminderSentAction: vi.fn(), saveReminderTemplateAction: vi.fn(),
}))
vi.mock('react-hot-toast', () => ({ default: { success: vi.fn(), error: vi.fn() } }))

const list = vi.mocked(listRemindersAction)
const mark = vi.mocked(markReminderSentAction)
const unmark = vi.mocked(unmarkReminderSentAction)
const saveTemplate = vi.mocked(saveReminderTemplateAction)

const item = (over: Partial<ReminderItem> = {}): ReminderItem => {
  const who = over.who === undefined ? 'María Pérez' : over.who
  return {
    appointmentId: 'a-1', date: '2026-12-10', startTime: '10:00', endTime: '10:30', title: 'Control', who, resourceName: 'Ana',
    phoneStatus: 'ok', phoneFrom: 'cliente', message: `Hola ${who}, te recordamos tu cita el jueves 10 de diciembre a las 10:00 con Ana en Org.`,
    link: 'https://wa.me/56911112222?text=Hola', sentAt: null, sentByName: null, rescheduled: false, ...over,
  }
}
const reminders = (items: ReminderItem[] = [item()], over: Partial<ReminderList> = {}): ReminderList => ({
  range: 'manana', from: '2026-12-10', to: '2026-12-10', items, template: DEFAULT_REMINDER_TEMPLATE, usesDefaultTemplate: true, ...over,
})
const ok = (items?: ReminderItem[], over?: Partial<ReminderList>) => ({ error: '', reminders: reminders(items, over) })

const open = async (result = ok()) => {
  list.mockResolvedValue(result)
  render(<RemindersDialog open onOpenChange={vi.fn()} organizationId={ORG} timezone="America/Santiago" locale="es-CL" />)
  await waitFor(() => expect(screen.queryByText('Cargando recordatorios…')).toBeNull())
}
const firstRow = () => screen.getAllByRole('listitem')[0]

beforeEach(() => {
  list.mockReset()
  mark.mockReset().mockResolvedValue({ error: '' })
  unmark.mockReset().mockResolvedValue({ error: '' })
  saveTemplate.mockReset().mockResolvedValue({ error: '', success: 'Mensaje guardado', template: 'Nuevo {fecha} {hora}', usesDefaultTemplate: false })
  vi.mocked(toast.success).mockClear()
  vi.mocked(toast.error).mockClear()
})
afterEach(cleanup)

describe('RemindersDialog · la lista', () => {
  it('al abrir pide los recordatorios de "Mañana" y los muestra con su mensaje', async () => {
    await open()
    expect(list).toHaveBeenCalledWith({ organizationId: ORG, range: 'manana' })
    expect(screen.getByRole('button', { name: 'Mañana' }).getAttribute('aria-pressed')).toBe('true')
    expect(screen.getByRole('heading', { name: 'Jueves 10 de diciembre' })).toBeTruthy()
    expect(within(firstRow()).getByText(/te recordamos tu cita el jueves 10 de diciembre a las 10:00 con Ana en Org/)).toBeTruthy()
  })

  it('mientras carga lo dice, y no muestra aún "no hay citas"', async () => {
    let finish: (value: Awaited<ReturnType<typeof listRemindersAction>>) => void = () => {}
    list.mockReturnValue(new Promise((resolve) => (finish = resolve)))
    render(<RemindersDialog open onOpenChange={vi.fn()} organizationId={ORG} timezone="America/Santiago" locale="es-CL" />)
    expect(screen.getByText('Cargando recordatorios…')).toBeTruthy()
    expect(screen.queryByText(/No hay citas pendientes/)).toBeNull()
    finish(ok())
    await screen.findByText(/te recordamos tu cita/)
  })

  it('cambiar de rango vuelve a pedir la lista de ese rango', async () => {
    await open()
    list.mockResolvedValue(ok([item({ appointmentId: 'a-2', who: 'Pedro Rojas', date: '2026-12-11' })], { range: '7dias' }))
    await userEvent.setup().click(screen.getByRole('button', { name: 'Próximos 7 días' }))
    expect((await screen.findAllByText(/Pedro Rojas/)).length).toBeGreaterThan(0)
    expect(list).toHaveBeenLastCalledWith({ organizationId: ORG, range: '7dias' })
    expect(screen.getByRole('button', { name: 'Próximos 7 días' }).getAttribute('aria-pressed')).toBe('true')
    expect(screen.queryByText(/María Pérez/)).toBeNull()
  })

  it('ofrece los cuatro rangos, con "Mañana" elegido, y "Hoy" pide las de hoy', async () => {
    await open()
    expect(screen.getAllByRole('button', { pressed: undefined }).map((b) => b.textContent).filter((t) => ['Hoy', 'Mañana', 'Próximos 2 días', 'Próximos 7 días'].includes(t ?? ''))).toEqual(['Hoy', 'Mañana', 'Próximos 2 días', 'Próximos 7 días'])
    list.mockResolvedValue(ok([item({ who: 'Viene hoy', date: '2026-12-09' })], { range: 'hoy' }))
    await userEvent.setup().click(screen.getByRole('button', { name: 'Hoy' }))
    expect((await screen.findAllByText(/Viene hoy/)).length).toBeGreaterThan(0)
    expect(list).toHaveBeenLastCalledWith({ organizationId: ORG, range: 'hoy' })
  })

  it('tocar el rango que ya está elegido no vuelve a pedir nada ni deja la pantalla cargando para siempre', async () => {
    await open()
    await userEvent.setup().click(screen.getByRole('button', { name: 'Mañana' }))
    expect(list).toHaveBeenCalledTimes(1)
    expect(screen.queryByText('Cargando recordatorios…')).toBeNull()
    expect(screen.getByText(/te recordamos tu cita/)).toBeTruthy() // la lista sigue a la vista
  })

  it('si llega tarde la respuesta de un rango que ya se cambió, se descarta', async () => {
    let late: (value: Awaited<ReturnType<typeof listRemindersAction>>) => void = () => {}
    list.mockReturnValueOnce(new Promise((resolve) => (late = resolve)))
    render(<RemindersDialog open onOpenChange={vi.fn()} organizationId={ORG} timezone="America/Santiago" locale="es-CL" />)
    list.mockResolvedValue(ok([item({ who: 'Del rango nuevo' })]))
    await userEvent.setup().click(screen.getByRole('button', { name: 'Próximos 2 días' }))
    await screen.findAllByText(/Del rango nuevo/)
    late(ok([item({ who: 'Respuesta vieja' })]))
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(screen.queryByText(/Respuesta vieja/)).toBeNull()
    expect(screen.getAllByText(/Del rango nuevo/).length).toBeGreaterThan(0)
  })

  it('agrupa por día y cuenta cuántas faltan por avisar', async () => {
    await open(ok([
      item({ appointmentId: '1', date: '2026-12-10', who: 'Uno' }),
      item({ appointmentId: '2', date: '2026-12-10', who: 'Dos', sentAt: '2026-12-09T17:05:00.000Z', sentByName: 'Dra. Paz' }),
      item({ appointmentId: '3', date: '2026-12-11', who: 'Tres' }),
    ]))
    expect(screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent)).toEqual(['Jueves 10 de diciembre', 'Viernes 11 de diciembre'])
    expect(within(screen.getByRole('region', { name: 'Jueves 10 de diciembre' })).getAllByRole('listitem')).toHaveLength(2)
    expect(screen.getByText('3 citas · 2 por avisar')).toBeTruthy()
  })

  it('sin citas lo dice, y con todas avisadas también', async () => {
    await open(ok([]))
    expect(screen.getByText('No hay citas pendientes para recordar en estos días.')).toBeTruthy()
    cleanup()
    await open(ok([item({ sentAt: '2026-12-09T17:05:00.000Z' })]))
    expect(screen.getByText('1 cita · todas avisadas')).toBeTruthy()
  })

  it('si falla la carga muestra el error y deja reintentar', async () => {
    list.mockResolvedValueOnce({ error: 'No tienes permisos para ver la agenda', reminders: null })
    render(<RemindersDialog open onOpenChange={vi.fn()} organizationId={ORG} timezone="America/Santiago" locale="es-CL" />)
    expect((await screen.findByRole('alert')).textContent).toContain('No tienes permisos para ver la agenda')
    list.mockResolvedValue(ok())
    await userEvent.setup().click(screen.getByRole('button', { name: 'Reintentar' }))
    expect(await screen.findByText(/te recordamos tu cita/)).toBeTruthy()
    expect(screen.queryByRole('alert')).toBeNull()
  })
})

describe('RemindersDialog · avisar por WhatsApp', () => {
  it('el botón es un enlace que abre WhatsApp en otra pestaña, de forma segura', async () => {
    await open()
    const link = screen.getByRole('link', { name: 'Enviar por WhatsApp' })
    expect(link.getAttribute('href')).toBe('https://wa.me/56911112222?text=Hola')
    expect(link.getAttribute('target')).toBe('_blank')
    expect(link.getAttribute('rel')).toBe('noopener noreferrer')
  })

  it('al abrirlo deja constancia de que se avisó y refresca la lista', async () => {
    await open()
    list.mockResolvedValue(ok([item({ sentAt: '2026-12-09T17:05:00.000Z', sentByName: 'Dra. Paz' })]))
    const link = screen.getByRole('link', { name: 'Enviar por WhatsApp' })
    link.addEventListener('click', (event) => event.preventDefault()) // en la prueba no se navega
    await userEvent.setup().click(link)
    await waitFor(() => expect(mark).toHaveBeenCalledWith({ organizationId: ORG, appointmentId: 'a-1' }))
    expect(await screen.findByText(/Avisada el 9 dic, 14:05 por Dra\. Paz/)).toBeTruthy()
  })

  it('una cita ya avisada ofrece "Volver a enviar" y "Quitar la marca"', async () => {
    await open(ok([item({ sentAt: '2026-12-09T17:05:00.000Z', sentByName: 'Dra. Paz' })]))
    expect(screen.getByRole('link', { name: 'Volver a enviar' })).toBeTruthy()
    expect(screen.queryByRole('link', { name: 'Enviar por WhatsApp' })).toBeNull()
    list.mockResolvedValue(ok([item()]))
    await userEvent.setup().click(screen.getByRole('button', { name: 'Quitar la marca' }))
    await waitFor(() => expect(unmark).toHaveBeenCalledWith({ organizationId: ORG, appointmentId: 'a-1' }))
    await waitFor(() => expect(screen.queryByText(/Avisada el/)).toBeNull())
  })

  it('una cita sin avisar no ofrece quitar la marca', async () => {
    await open()
    expect(screen.queryByRole('button', { name: 'Quitar la marca' })).toBeNull()
  })

  it('una cita que cambió de hora después de avisar lo dice', async () => {
    await open(ok([item({ rescheduled: true })]))
    expect(screen.getByText('La cita cambió de hora después de avisar: hay que avisar de nuevo.')).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Enviar por WhatsApp' })).toBeTruthy()
  })

  it('si no se pudo dejar constancia, avisa del error', async () => {
    await open()
    mark.mockResolvedValue({ error: 'No tienes permisos para modificar la agenda' })
    const link = screen.getByRole('link', { name: 'Enviar por WhatsApp' })
    link.addEventListener('click', (event) => event.preventDefault())
    await userEvent.setup().click(link)
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('No tienes permisos para modificar la agenda'))
  })

  it('sin teléfono no hay botón de WhatsApp: dice por qué, y el mensaje se puede copiar igual', async () => {
    await open(ok([item({ phoneStatus: 'missing', phoneFrom: null, link: null })]))
    expect(screen.queryByRole('link')).toBeNull()
    expect(screen.getByText(/Sin teléfono\. Agrégalo en la cita/)).toBeTruthy()
    expect(screen.getByRole('button', { name: /Copiar mensaje/ })).toBeTruthy()
  })

  it('con un teléfono que no sirve lo explica', async () => {
    await open(ok([item({ phoneStatus: 'invalid', link: null })]))
    expect(screen.getByText(/El teléfono no sirve para WhatsApp/)).toBeTruthy()
    expect(screen.queryByRole('link')).toBeNull()
  })

  it('"Copiar mensaje" copia el texto exacto y avisa', async () => {
    const user = userEvent.setup() // userEvent pone su propio portapapeles: el de la prueba va después
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    await open()
    await user.click(screen.getByRole('button', { name: /Copiar mensaje/ }))
    expect(writeText).toHaveBeenCalledWith('Hola María Pérez, te recordamos tu cita el jueves 10 de diciembre a las 10:00 con Ana en Org.')
    expect(toast.success).toHaveBeenCalledWith('Mensaje copiado')
  })

  it('si el navegador no deja copiar, lo dice', async () => {
    const user = userEvent.setup()
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: vi.fn().mockRejectedValue(new Error('denied')) }, configurable: true })
    await open()
    await user.click(screen.getByRole('button', { name: /Copiar mensaje/ }))
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('No se pudo copiar el mensaje'))
  })
})

describe('RemindersDialog · editar el mensaje', () => {
  const editor = async (over: Partial<ReminderList> = {}) => {
    await open(ok([item()], over))
    await userEvent.setup().click(screen.getByRole('button', { name: /Editar el mensaje/ }))
    return screen.getByLabelText('Mensaje del recordatorio') as HTMLTextAreaElement
  }

  it('abre con el mensaje actual y una vista previa con datos de ejemplo', async () => {
    const field = await editor()
    expect(field.value).toBe(DEFAULT_REMINDER_TEMPLATE)
    expect(screen.getByText('Estás usando el mensaje original.', { exact: false })).toBeTruthy()
    expect(screen.getByTestId('template-preview').textContent).toBe('Hola María, te recordamos tu cita el jueves 10 de diciembre a las 10:00 con Ana en Tu empresa. Si no puedes asistir, avísanos con anticipación.')
  })

  it('"Guardar" está apagado mientras no haya cambios', async () => {
    await editor()
    expect((screen.getByRole('button', { name: 'Guardar mensaje' }) as HTMLButtonElement).disabled).toBe(true)
  })

  it('la vista previa sigue lo que se escribe', async () => {
    const field = await editor()
    fireEvent.change(field, { target: { value: 'Te esperamos el {fecha} a las {hora}' } })
    expect(screen.getByTestId('template-preview').textContent).toBe('Te esperamos el jueves 10 de diciembre a las 10:00')
  })

  it('una plantilla rota muestra el motivo, apaga "Guardar" y esconde la vista previa', async () => {
    const field = await editor()
    fireEvent.change(field, { target: { value: 'Hola {nombre}, {fecha} {hora}' } })
    expect((await screen.findByRole('alert')).textContent).toMatch(/La variable \{nombre\} no existe/)
    expect((screen.getByRole('button', { name: 'Guardar mensaje' }) as HTMLButtonElement).disabled).toBe(true)
    expect(screen.queryByTestId('template-preview')).toBeNull()
    fireEvent.change(field, { target: { value: 'Solo texto' } })
    expect(screen.getByRole('alert').textContent).toBe('El mensaje debe incluir {fecha} y {hora}')
  })

  it('un clic en una variable la inserta donde está el cursor', async () => {
    const field = await editor()
    fireEvent.change(field, { target: { value: 'Cita el  a las ' } })
    field.setSelectionRange(8, 8) // entre "el " y " a las"
    await userEvent.setup().click(screen.getByRole('button', { name: 'Insertar Día de la cita (jueves 10 de diciembre)' }))
    expect(field.value).toBe('Cita el {fecha} a las ')
  })

  it('una variable sin cursor elegido se agrega al final', async () => {
    const field = await editor()
    fireEvent.change(field, { target: { value: 'Te esperamos' } })
    field.setSelectionRange(12, 12)
    await userEvent.setup().click(screen.getByRole('button', { name: 'Insertar Hora de la cita (10:00)' }))
    expect(field.value).toBe('Te esperamos{hora}')
  })

  it('al guardar manda la plantilla, avisa y refresca la lista con el mensaje nuevo', async () => {
    const field = await editor()
    fireEvent.change(field, { target: { value: 'Nuevo {fecha} {hora}' } })
    list.mockResolvedValue(ok([item({ message: 'Nuevo jueves 10 de diciembre 10:00' })], { template: 'Nuevo {fecha} {hora}', usesDefaultTemplate: false }))
    await userEvent.setup().click(screen.getByRole('button', { name: 'Guardar mensaje' }))
    await waitFor(() => expect(saveTemplate).toHaveBeenCalledWith({ organizationId: ORG, template: 'Nuevo {fecha} {hora}' }))
    expect(toast.success).toHaveBeenCalledWith('Mensaje guardado')
    expect(await within(firstRow()).findByText('Nuevo jueves 10 de diciembre 10:00')).toBeTruthy()
  })

  it('si el servidor la rechaza, muestra el motivo y conserva lo escrito', async () => {
    saveTemplate.mockResolvedValue({ error: 'No tienes permisos para modificar la agenda', success: '', template: null, usesDefaultTemplate: false })
    const field = await editor()
    fireEvent.change(field, { target: { value: 'Nuevo {fecha} {hora}' } })
    await userEvent.setup().click(screen.getByRole('button', { name: 'Guardar mensaje' }))
    expect((await screen.findByRole('alert')).textContent).toBe('No tienes permisos para modificar la agenda')
    expect(field.value).toBe('Nuevo {fecha} {hora}')
    expect(toast.success).not.toHaveBeenCalled()
  })

  it('con un mensaje propio ofrece restablecer el original, y lo manda como null', async () => {
    const field = await editor({ template: 'Propio {fecha} {hora}', usesDefaultTemplate: false })
    expect(field.value).toBe('Propio {fecha} {hora}')
    expect(screen.getByText('Estás usando un mensaje propio.', { exact: false })).toBeTruthy()
    saveTemplate.mockResolvedValue({ error: '', success: 'Mensaje restablecido', template: DEFAULT_REMINDER_TEMPLATE, usesDefaultTemplate: true })
    await userEvent.setup().click(screen.getByRole('button', { name: 'Restablecer el mensaje original' }))
    await waitFor(() => expect(saveTemplate).toHaveBeenCalledWith({ organizationId: ORG, template: null }))
    await waitFor(() => expect((screen.getByLabelText('Mensaje del recordatorio') as HTMLTextAreaElement).value).toBe(DEFAULT_REMINDER_TEMPLATE))
  })

  it('con el mensaje original no ofrece restablecer', async () => {
    await editor()
    expect(screen.queryByRole('button', { name: 'Restablecer el mensaje original' })).toBeNull()
  })

  it('el editor no se ofrece hasta que cargó la lista', async () => {
    list.mockReturnValue(new Promise(() => {}))
    render(<RemindersDialog open onOpenChange={vi.fn()} organizationId={ORG} timezone="America/Santiago" locale="es-CL" />)
    expect((screen.getByRole('button', { name: /Editar el mensaje/ }) as HTMLButtonElement).disabled).toBe(true)
  })
})

describe('RemindersDialog · colores con significado', () => {
  const li = () => screen.getAllByRole('listitem')[0]

  it('una cita por avisar lleva borde ámbar y la etiqueta "Por avisar"', async () => {
    await open()
    expect(li().className).toContain('border-l-amber-500')
    expect(within(li()).getByText('Por avisar').className).toContain('bg-amber-100')
  })

  it('una avisada lleva borde verde y ya no la etiqueta de pendiente', async () => {
    await open(ok([item({ sentAt: '2026-12-09T17:05:00.000Z', sentByName: 'Dra. Paz' })]))
    expect(li().className).toContain('border-l-green-600')
    expect(within(li()).queryByText('Por avisar')).toBeNull()
    expect(within(li()).getByText(/Avisada el/).className).toContain('text-green-700')
  })

  it('una que cambió de hora vuelve a ámbar y lo dice', async () => {
    await open(ok([item({ rescheduled: true })]))
    expect(li().className).toContain('border-l-amber-500')
    expect(within(li()).getByText('Por avisar de nuevo')).toBeTruthy()
  })

  it('sin teléfono sigue "por avisar", con su aviso en ámbar', async () => {
    await open(ok([item({ phoneStatus: 'missing', phoneFrom: null, link: null })]))
    expect(within(li()).getByText('Por avisar')).toBeTruthy()
    expect(within(li()).getByText(/Sin teléfono/).className).toContain('text-amber-700')
  })
})
