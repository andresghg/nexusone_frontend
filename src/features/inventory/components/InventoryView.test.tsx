// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_DISPLAY_FORMAT } from '@/features/billing/types/billing'
import type { ProductRow } from '../types/inventory'
import type { InventoryQuery } from '../utils/inventoryParams'
import { InventoryView } from './InventoryView'

vi.mock('../action/product-action', () => ({
  createProductAction: vi.fn(),
  updateProductAction: vi.fn(),
  setProductActiveAction: vi.fn(),
  setProductsTaxRateAction: vi.fn(),
}))
vi.mock('../action/category-action', () => ({
  createCategoryAction: vi.fn(),
  renameCategoryAction: vi.fn(),
  deleteCategoryAction: vi.fn(),
}))
vi.mock('../action/stock-action', () => ({ getProductHistoryAction: vi.fn(), recordMovementAction: vi.fn() }))
vi.mock('react-hot-toast', () => ({ default: { success: vi.fn(), error: vi.fn() } }))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn(), refresh: vi.fn() }),
  usePathname: () => '/dashboard/acme/pos/inventario',
}))

const query: InventoryQuery = { q: '', category: '', status: 'active', low: false, page: 1 }
const product: ProductRow = {
  id: 'p-1', sku: 'COLA', barcode: null, name: 'Cola 1L', description: null, unit: 'un',
  price: 1500, cost: 900, taxRate: null, minStock: 2, trackStock: true, active: true,
  categoryId: null, categoryName: null, stock: 10, createdAt: '2026-11-01T00:00:00.000Z',
}

afterEach(cleanup)

describe('InventoryView', () => {
  it('con permiso de escritura no repite claves entre sus diálogos (React avisaría por consola)', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    const { getByRole } = render(
      <InventoryView
        organizationId="11111111-1111-4111-8111-111111111111"
        products={[product]}
        total={1}
        categories={[]}
        query={query}
        pageSize={25}
        canWrite
        display={DEFAULT_DISPLAY_FORMAT}
      />,
    )
    // Abrir y cerrar el formulario cambia su clave: tampoco debe chocar con la del diálogo de impuesto
    await userEvent.setup({ pointerEventsCheck: 0, delay: null }).click(getByRole('button', { name: /nuevo producto/i }))

    const duplicates = error.mock.calls.filter((call) => String(call[0]).includes('two children with the same key'))
    expect(duplicates).toHaveLength(0)
    error.mockRestore()
  })
})
