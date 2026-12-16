// @vitest-environment jsdom
import { cleanup, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { productsReport } from './fixtures.test-util'
import { ProductsTab } from './ProductsTab'

afterEach(cleanup)
const items = () => within(screen.getByRole('list', { name: 'Productos más vendidos' })).getAllByRole('listitem')

describe('ProductsTab', () => {
  it('lista los productos en el orden recibido, con SKU, cantidad e importe', () => {
    render(<ProductsTab report={productsReport()} />)
    const rows = items()
    expect(rows).toHaveLength(3)
    expect(rows[0].textContent).toContain('Cola 1L')
    expect(rows[0].textContent).toContain('COLA · 4 un')
    expect(rows[0].textContent).toMatch(/\$\s?4\.760/)
    expect(rows[1].textContent).toContain('Agua 500ml')
  })

  it('un concepto libre se muestra como tal y respeta decimales de cantidad', () => {
    render(<ProductsTab report={productsReport()} />)
    expect(items()[2].textContent).toContain('Concepto libre · 1,5 un')
  })

  it('las barras son proporcionales al mayor y no se leen como dato (están ocultas a lectores de pantalla)', () => {
    render(<ProductsTab report={productsReport()} />)
    const bars = items().map((row) => row.querySelector('[aria-hidden]:last-child > div') as HTMLElement)
    expect(bars.map((bar) => bar.style.width)).toEqual(['100%', '84%', '42%']) // 4.760 / 4.000 / 2.000
  })

  it('por cantidad las barras miden unidades, no importe', () => {
    render(<ProductsTab report={productsReport({ rank: 'quantity' })} />)
    expect(screen.getByText('Más vendidos por cantidad')).toBeTruthy()
    const widths = items().map((row) => (row.querySelector('[aria-hidden]:last-child > div') as HTMLElement).style.width)
    expect(widths).toEqual(['40%', '100%', '15%']) // 4 / 10 / 1,5 unidades
  })

  it('por importe lo dice en el título', () => {
    render(<ProductsTab report={productsReport()} />)
    expect(screen.getByText('Más vendidos por importe')).toBeTruthy()
  })

  it('una barra nunca desaparece del todo aunque sea muy chica', () => {
    const base = productsReport()
    render(<ProductsTab report={productsReport({ products: [base.products[0], { ...base.products[1], total: 1 }] })} />)
    expect((items()[1].querySelector('[aria-hidden]:last-child > div') as HTMLElement).style.width).toBe('2%')
  })

  it('sin productos explica por qué', () => {
    render(<ProductsTab report={productsReport({ products: [], unsold: [] })} />)
    expect(screen.getByText('Sin productos vendidos en este período')).toBeTruthy()
    expect(screen.getByText(/totalmente acreditado/)).toBeTruthy()
    expect(screen.queryByRole('list')).toBeNull()
  })

  it('sin ventas pero con stock, igual muestra lo que está detenido en bodega', () => {
    render(<ProductsTab report={productsReport({ products: [] })} />)
    expect(screen.getByText('Sin productos vendidos en este período')).toBeTruthy()
    expect(screen.getByRole('list', { name: 'Productos con stock sin ventas' })).toBeTruthy()
  })

  it('usa la moneda y el idioma de la empresa', () => {
    render(<ProductsTab report={productsReport({ display: { currency: 'USD', currencyDecimals: 2, locale: 'en-US', timezone: 'America/New_York' } })} />)
    expect(items()[0].textContent).toContain('$4,760.00')
    expect(items()[2].textContent).toContain('1.5 un')
  })
})

describe('ProductsTab · contexto del ranking', () => {
  const unsoldItems = () => within(screen.getByRole('list', { name: 'Productos con stock sin ventas' })).getAllByRole('listitem')

  it('resume el importe vendido frente al período anterior, y cuántos productos distintos se vendieron', () => {
    render(<ProductsTab report={productsReport()} />)
    const summary = screen.getByText('Importe vendido').closest('div')!
    expect(summary.textContent).toMatch(/\$\s?12\.000/)
    expect(summary.textContent).toContain('20 %') // 12.000 vs 10.000
    expect(summary.textContent).toContain('más que el período anterior')
    expect(summary.textContent).toContain('vs 9 oct 2026 al 31 oct 2026')
    expect(screen.getByText('Productos vendidos').closest('div')!.textContent).toContain('5')
  })

  it('la concentración suma la participación de los tres primeros', () => {
    render(<ProductsTab report={productsReport()} />)
    expect(screen.getByText('Concentración').closest('div')!.textContent).toContain('89,7 %') // 39,7 + 33,3 + 16,7
  })

  it('cada producto muestra su participación y su precio medio', () => {
    render(<ProductsTab report={productsReport()} />)
    expect(items()[0].textContent).toContain('39,7 % de las ventas')
    expect(items()[0].textContent).toMatch(/precio medio \$\s?1\.190/)
  })

  it('la variación compara con el período anterior según lo que se ordena (importe o cantidad)', () => {
    const { unmount } = render(<ProductsTab report={productsReport()} />)
    // Por importe: Cola 4.760 vs 2.380 (+100 %), Agua 4.000 vs 4.800 (−17 %), Flete sin ventas antes (nuevo)
    expect(items()[0].textContent).toContain('100 % más que el período anterior')
    expect(items()[1].textContent).toContain('17 % menos que el período anterior')
    expect(items()[2].textContent).toContain('No se vendía en el período anterior')
    unmount()

    // Por cantidad: Cola 4 vs 2 (+100 %), Agua 10 vs 12 (−17 %)
    render(<ProductsTab report={productsReport({ rank: 'quantity' })} />)
    expect(items()[1].textContent).toContain('17 % menos que el período anterior')
  })

  it('un producto igual que antes lo dice, sin inventar un cambio', () => {
    const base = productsReport()
    render(<ProductsTab report={productsReport({ products: [{ ...base.products[0], previousTotal: base.products[0].total }] })} />)
    expect(items()[0].textContent).toContain('Sin cambios frente al período anterior')
  })

  it('lista los productos con stock y sin ventas, con su stock y su valor en bodega', () => {
    render(<ProductsTab report={productsReport()} />)
    expect(screen.getByText('Con stock y sin ventas en el período')).toBeTruthy()
    const rows = unsoldItems()
    expect(rows).toHaveLength(2)
    expect(rows[0].textContent).toContain('Vino reserva')
    expect(rows[0].textContent).toContain('VINO · 24 un en stock')
    expect(rows[0].textContent).toMatch(/\$\s?96\.000/)
    expect(rows[1].textContent).toContain('5,5 kg en stock')
  })

  it('sin productos detenidos en bodega no muestra esa sección', () => {
    render(<ProductsTab report={productsReport({ unsold: [] })} />)
    expect(screen.queryByText('Con stock y sin ventas en el período')).toBeNull()
  })
})

