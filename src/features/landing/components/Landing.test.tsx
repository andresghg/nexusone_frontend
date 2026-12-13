// @vitest-environment jsdom
import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { installMatchMedia } from '@/hooks/hooks.test-util'
import { AVAILABLE_MODULES } from '../data/businessProfiles'
import { Landing } from './Landing'

beforeEach(() => {
  window.localStorage.clear()
  installMatchMedia({ '(prefers-color-scheme: dark)': false }) // el selector de tema lee el tema del sistema
})
afterEach(cleanup)
const href = (name: string | RegExp, scope: HTMLElement = document.body) => within(scope).getByRole('link', { name }).getAttribute('href')

describe('Landing · estructura', () => {
  it('tiene un solo título principal con la promesa de adaptabilidad', () => {
    render(<Landing signedIn={false} />)
    const h1 = screen.getAllByRole('heading', { level: 1 })
    expect(h1).toHaveLength(1)
    expect(h1[0].textContent).toBe('El sistema de gestión que se adapta a tu empresa')
  })

  it('tiene los puntos de referencia de la página: encabezado, navegación con nombre, contenido principal y pie', () => {
    render(<Landing signedIn={false} />)
    expect(screen.getByRole('banner')).toBeTruthy()
    expect(screen.getByRole('navigation', { name: 'Principal' })).toBeTruthy()
    expect(screen.getAllByRole('main')).toHaveLength(1)
    expect(screen.getByRole('contentinfo')).toBeTruthy()
  })

  it('cada sección tiene su encabezado y queda nombrada', () => {
    render(<Landing signedIn={false} />)
    expect(screen.getByRole('region', { name: 'Lo que ya puedes usar hoy' })).toBeTruthy()
    expect(screen.getByRole('region', { name: 'Lo que no existe, lo construimos' })).toBeTruthy()
    expect(screen.getByRole('region', { name: /Empieza con lo que ya existe/ })).toBeTruthy()
  })

  it('el selector de negocio está en la primera pantalla', () => {
    render(<Landing signedIn={false} />)
    expect(screen.getByRole('group', { name: 'Elige cómo trabaja tu negocio' })).toBeTruthy()
  })

  it('"Ver qué incluye hoy" salta a la sección de lo disponible', () => {
    const { container } = render(<Landing signedIn={false} />)
    expect(href('Ver qué incluye hoy')).toBe('#hoy')
    expect(container.querySelector('#hoy')).not.toBeNull()
  })
})

describe('Landing · contenido honesto', () => {
  it('lista como disponibles exactamente los módulos que existen hoy', () => {
    render(<Landing signedIn={false} />)
    const section = screen.getByRole('region', { name: 'Lo que ya puedes usar hoy' })
    const names = within(section).getAllByRole('heading', { level: 3 }).map((h) => h.textContent)
    expect(names).toEqual([...AVAILABLE_MODULES])
  })

  it('la Agenda figura entre lo que ya se puede usar', () => {
    render(<Landing signedIn={false} />)
    const section = screen.getByRole('region', { name: 'Lo que ya puedes usar hoy' })
    const agenda = within(section).getByRole('heading', { level: 3, name: 'Agenda' })
    expect(agenda.parentElement!.textContent).toMatch(/profesionales/)
  })

  it('no menciona como disponible nada de lo que figura "Pronto"', () => {
    const { container } = render(<Landing signedIn={false} />)
    const text = container.textContent ?? ''
    for (const soon of ['Calendario', 'Tareas', 'Mensajería', 'Bancos']) expect(text).not.toContain(soon)
  })

  it('no promete precios, plazos ni facturación electrónica', () => {
    const { container } = render(<Landing signedIn={false} />)
    const text = container.textContent ?? ''
    expect(text).not.toMatch(/\$\s?\d/)
    expect(text).not.toMatch(/\b\d+\s*(días|semanas|horas)\b/i)
    expect(text).not.toMatch(/SII|electrónic/i)
  })

  it('explica los tres pasos de un módulo a medida, como una lista ordenada', () => {
    render(<Landing signedIn={false} />)
    const steps = within(screen.getByRole('region', { name: 'Lo que no existe, lo construimos' })).getAllByRole('listitem')
    expect(steps.map((s) => s.textContent)).toEqual([
      '1Nos cuentas cómo trabaja tu negocio.',
      '2Definimos juntos qué debe incluir el módulo.',
      '3Lo desarrollamos y aparece en tu menú, junto a los demás.',
    ])
  })
})

describe('Landing · secciones nuevas', () => {
  it('tiene recorrido de módulos, cómo empezar, a medida, preguntas y cierre, cada uno nombrado', () => {
    render(<Landing signedIn={false} />)
    for (const name of ['Lo que ya puedes usar hoy', 'Así se empieza', 'Lo que no existe, lo construimos', 'Preguntas frecuentes']) {
      expect(screen.getByRole('region', { name })).toBeTruthy()
    }
  })

  it('los pasos para empezar son una lista ordenada de tres', () => {
    render(<Landing signedIn={false} />)
    expect(within(screen.getByRole('region', { name: 'Así se empieza' })).getAllByRole('listitem')).toHaveLength(3)
  })

  it('las ilustraciones de los módulos están ocultas para el lector de pantalla y se avisa que son de ejemplo', () => {
    const { container } = render(<Landing signedIn={false} />)
    expect(container.querySelectorAll('#hoy [aria-hidden]').length).toBeGreaterThanOrEqual(5)
    expect(screen.getByText(/ilustraciones con datos de ejemplo/)).toBeTruthy()
  })

  it('las preguntas se despliegan y la de recordatorios dice la verdad: no se envían solos', async () => {
    render(<Landing signedIn={false} />)
    const question = screen.getByRole('button', { name: '¿Cómo funcionan los recordatorios de la agenda?' })
    expect(question.getAttribute('aria-expanded')).toBe('false')
    await userEvent.click(question)
    expect(question.getAttribute('aria-expanded')).toBe('true')
    expect(screen.getByText(/No se envían solos/)).toBeTruthy()
  })

  it('el pie enlaza a las secciones y esas secciones existen', () => {
    const { container } = render(<Landing signedIn={false} />)
    const footerNav = screen.getByRole('navigation', { name: 'Secciones' })
    for (const anchor of ['#hoy', '#como-funciona', '#a-medida', '#preguntas']) {
      expect(within(footerNav).getAllByRole('link').map((l) => l.getAttribute('href'))).toContain(anchor)
      expect(container.querySelector(anchor)).not.toBeNull()
    }
  })

  it('en el celular hay un menú que se despliega (hamburguesa)', () => {
    render(<Landing signedIn={false} />)
    expect(screen.getByRole('button', { name: 'Abrir menú' })).toBeTruthy()
  })

  it('ofrece cambiar el tema con un solo botón, como el panel', () => {
    render(<Landing signedIn={false} />)
    expect(screen.getByRole('button', { name: 'Cambiar a modo oscuro' })).toBeTruthy()
  })
})

describe('Landing · acciones según la sesión', () => {
  it('sin sesión: crear cuenta, iniciar sesión, y nunca "Ir a mi panel"', () => {
    render(<Landing signedIn={false} />)
    const nav = screen.getByRole('navigation', { name: 'Principal' })
    expect(href('Crear mi cuenta', nav)).toBe('/auth/registrar')
    expect(href('Iniciar sesión', nav)).toBe('/auth/login')
    expect(screen.queryByRole('link', { name: 'Ir a mi panel' })).toBeNull()
  })

  it('con sesión: lleva al panel y no ofrece registrarse ni iniciar sesión', () => {
    render(<Landing signedIn />)
    expect(href('Ir a mi panel', screen.getByRole('navigation', { name: 'Principal' }))).toBe('/dashboard')
    expect(screen.queryByRole('link', { name: 'Crear mi cuenta' })).toBeNull()
    expect(screen.queryByRole('link', { name: 'Iniciar sesión' })).toBeNull()
  })

  it('la acción principal se repite en la portada y en el cierre, y lleva al mismo lugar', () => {
    render(<Landing signedIn={false} />)
    const links = screen.getAllByRole('link', { name: 'Crear mi cuenta' })
    expect(links.length).toBeGreaterThanOrEqual(3)
    for (const link of links) expect(link.getAttribute('href')).toBe('/auth/registrar')
  })

  it('el nombre del producto lleva al inicio', () => {
    render(<Landing signedIn={false} />)
    expect(href('NexusOne', screen.getByRole('banner'))).toBe('/')
  })
})

describe('Landing · pedir un módulo', () => {
  it('con un correo de contacto abre el correo con el asunto ya escrito', () => {
    render(<Landing signedIn={false} contactEmail="hola@nexusone.cl" />)
    expect(href('Cuéntanos qué necesita tu negocio')).toBe(`mailto:hola@nexusone.cl?subject=${encodeURIComponent('Quiero un módulo a medida')}`)
  })

  it('sin correo configurado lleva a crear la cuenta (no queda un enlace roto)', () => {
    render(<Landing signedIn={false} contactEmail="" />)
    expect(href('Cuéntanos qué necesita tu negocio')).toBe('/auth/registrar')
  })

  it('sin correo y con sesión lleva al panel', () => {
    render(<Landing signedIn contactEmail="" />)
    expect(href('Cuéntanos qué necesita tu negocio')).toBe('/dashboard')
  })
})
