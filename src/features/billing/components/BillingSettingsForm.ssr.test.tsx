// @vitest-environment node
// El formulario se renderiza primero en el servidor (sin navegador): los desplegables de moneda y zona horaria no
// deben romperse ahí, y el valor guardado debe verse ya en el HTML inicial.
import { renderToString } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { DEFAULT_BILLING_SETTINGS } from '../types/billing'
import { BillingSettingsForm } from './BillingSettingsForm'

vi.mock('../action/billing-settings-action', () => ({ updateBillingSettingsAction: vi.fn() }))
vi.mock('react-hot-toast', () => ({ default: { success: vi.fn(), error: vi.fn() } }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }))

describe('BillingSettingsForm · render en el servidor', () => {
  it('pinta la moneda y la zona horaria guardadas sin abrir los desplegables', () => {
    const html = renderToString(
      <BillingSettingsForm organizationId="11111111-1111-4111-8111-111111111111" settings={structuredClone(DEFAULT_BILLING_SETTINGS)} />,
    )
    expect(html).toContain('CLP · Peso chileno')
    expect(html).toContain('America/Santiago')
    // La lista larga solo se arma al abrir: no viaja en el HTML inicial
    expect(html).not.toContain('Asia/Tokyo')
    expect(html).not.toContain('JPY')
  })
})
