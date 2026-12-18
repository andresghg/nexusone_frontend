import { describe, expect, it } from 'vitest'
import { PERMISSIONS } from '@/types/navigation'
import { resolvePermissions, resolvePermissionsWithAccess } from './permissions'

const ALL_MODULES = ['pos', 'gestion', 'finanzas']

describe('resolvePermissions', () => {
  it('owner y admin con todos los módulos reciben todos los permisos', () => {
    expect(resolvePermissions('owner', ALL_MODULES)).toEqual([...PERMISSIONS])
    expect(resolvePermissions('admin', ALL_MODULES)).toEqual([...PERMISSIONS])
  })

  it('member nunca recibe finanzas ni gestión de usuarios', () => {
    const perms = resolvePermissions('member', ALL_MODULES)
    expect(perms.some((p) => p.startsWith('finanzas.'))).toBe(false)
    expect(perms).not.toContain('config.usuarios.read')
    expect(perms).toContain('pos.facturacion.create')
  })

  it('un módulo desactivado quita sus permisos aunque el rol los tenga', () => {
    const perms = resolvePermissions('owner', ['pos'])
    expect(perms.filter((p) => p.startsWith('gestion.') || p.startsWith('finanzas.'))).toEqual([])
    expect(perms).toContain('pos.inventario.read')
  })

  it('dashboard y configuración no dependen de módulos activos', () => {
    const perms = resolvePermissions('owner', [])
    expect(perms).toContain('dashboard.read')
    expect(perms).toContain('config.empresa.read')
    expect(perms).toContain('config.usuarios.read')
  })

  it('un rol desconocido no recibe nada', () => {
    expect(resolvePermissions('hacker', ALL_MODULES)).toEqual([])
  })

  it('member lee inventario pero no puede modificarlo', () => {
    const perms = resolvePermissions('member', ALL_MODULES)
    expect(perms).toContain('pos.inventario.read')
    expect(perms).not.toContain('pos.inventario.write')
  })

  it('sin el módulo pos activo nadie toca inventario', () => {
    for (const role of ['owner', 'admin', 'member']) {
      const perms = resolvePermissions(role, ['gestion', 'finanzas'])
      expect(perms.filter((p) => p.startsWith('pos.'))).toEqual([])
    }
  })

  it('configurar la facturación es solo de owner y admin', () => {
    expect(resolvePermissions('owner', ALL_MODULES)).toContain('pos.facturacion.configure')
    expect(resolvePermissions('admin', ALL_MODULES)).toContain('pos.facturacion.configure')
    expect(resolvePermissions('member', ALL_MODULES)).not.toContain('pos.facturacion.configure')
  })

  it('clientes: todos los roles leen y modifican, y solo con el módulo pos activo', () => {
    for (const role of ['owner', 'admin', 'member']) {
      const perms = resolvePermissions(role, ALL_MODULES)
      expect(perms).toContain('pos.clientes.read')
      expect(perms).toContain('pos.clientes.write')
    }
    const withoutPos = resolvePermissions('owner', ['gestion', 'finanzas'])
    expect(withoutPos).not.toContain('pos.clientes.read')
    expect(withoutPos).not.toContain('pos.clientes.write')
  })

  it('anular documentos es solo de owner y admin', () => {
    expect(resolvePermissions('owner', ALL_MODULES)).toContain('pos.facturacion.void')
    expect(resolvePermissions('admin', ALL_MODULES)).toContain('pos.facturacion.void')
    expect(resolvePermissions('member', ALL_MODULES)).not.toContain('pos.facturacion.void')
    // emitir sí lo puede hacer quien factura
    expect(resolvePermissions('member', ALL_MODULES)).toContain('pos.facturacion.create')
  })

  it('ajustar precios (descuentos e impuesto por línea) es solo de owner y admin', () => {
    expect(resolvePermissions('owner', ALL_MODULES)).toContain('pos.facturacion.adjust')
    expect(resolvePermissions('admin', ALL_MODULES)).toContain('pos.facturacion.adjust')
    expect(resolvePermissions('member', ALL_MODULES)).not.toContain('pos.facturacion.adjust')
  })
})

describe('resolvePermissionsWithAccess', () => {
  const state = (s: 'active' | 'grace' | 'read_only' | 'off') => ({ state: s })
  const all = { pos: state('active'), gestion: state('active'), finanzas: state('active') }

  it('con todo activo equivale a resolvePermissions', () => {
    for (const role of ['owner', 'admin', 'member']) {
      expect(resolvePermissionsWithAccess(role, all)).toEqual(resolvePermissions(role, ALL_MODULES))
    }
  })

  it('en gracia funciona completo', () => {
    expect(resolvePermissionsWithAccess('owner', { ...all, pos: state('grace') })).toEqual([...PERMISSIONS])
  })

  it('en solo lectura quedan únicamente los permisos de lectura de ese módulo', () => {
    const perms = resolvePermissionsWithAccess('owner', { ...all, pos: state('read_only') })
    expect(perms).toContain('pos.facturacion.read')
    expect(perms).toContain('pos.inventario.read')
    expect(perms).toContain('pos.clientes.read')
    for (const blocked of ['pos.facturacion.create', 'pos.facturacion.void', 'pos.facturacion.configure', 'pos.facturacion.adjust', 'pos.clientes.write', 'pos.inventario.write'] as const) {
      expect(perms).not.toContain(blocked)
    }
  })

  it('solo lectura en un módulo no afecta a los demás', () => {
    const perms = resolvePermissionsWithAccess('owner', { ...all, pos: state('read_only') })
    expect(perms).toContain('finanzas.reportes.read')
    expect(perms).toContain('gestion.tareas.read')
  })

  it('un módulo apagado o ausente no da ningún permiso', () => {
    const perms = resolvePermissionsWithAccess('owner', { pos: state('off'), gestion: undefined })
    expect(perms.filter((p) => !p.startsWith('dashboard.') && !p.startsWith('config.'))).toEqual([])
  })

  it('el panel y la configuración siguen disponibles aunque no se pague nada: así se puede entrar a pagar', () => {
    const perms = resolvePermissionsWithAccess('owner', {})
    expect(perms).toEqual(expect.arrayContaining(['dashboard.read', 'config.empresa.read', 'config.usuarios.read']))
  })

  it('un miembro no gana permisos que su rol no tiene, ni en gracia', () => {
    const perms = resolvePermissionsWithAccess('member', all)
    expect(perms).not.toContain('pos.facturacion.void')
    expect(perms).not.toContain('finanzas.reportes.read')
  })

  it('un rol desconocido no recibe nada', () => {
    expect(resolvePermissionsWithAccess('hacker', all)).toEqual([])
  })
})

describe('permisos de la agenda', () => {
  const all = { pos: { state: 'active' as const }, gestion: { state: 'active' as const }, finanzas: { state: 'active' as const } }

  it('propietario y administrador leen y modifican la agenda; un miembro también (trabaja con las citas)', () => {
    for (const role of ['owner', 'admin', 'member']) {
      const perms = resolvePermissionsWithAccess(role, all)
      expect(perms, role).toEqual(expect.arrayContaining(['gestion.agenda.read', 'gestion.agenda.write']))
    }
  })

  it('con el módulo Gestión en solo lectura (pago vencido) se ve la agenda pero no se modifica', () => {
    const perms = resolvePermissionsWithAccess('owner', { ...all, gestion: { state: 'read_only' as const } })
    expect(perms).toContain('gestion.agenda.read')
    expect(perms).not.toContain('gestion.agenda.write')
  })

  it('con Gestión apagado la agenda no existe', () => {
    const perms = resolvePermissionsWithAccess('owner', { ...all, gestion: { state: 'off' as const } })
    expect(perms.filter((p) => p.startsWith('gestion.'))).toEqual([])
  })

  it('ya no existe el permiso antiguo del calendario', () => {
    expect(PERMISSIONS as readonly string[]).not.toContain('gestion.calendario.read')
  })
})

