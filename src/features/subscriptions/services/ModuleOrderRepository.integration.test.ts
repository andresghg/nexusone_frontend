// Confirmación de pagos contra Postgres real (PGlite): idempotencia, activación de módulos y atomicidad.
// Se salta solo si @electric-sql/pglite no está instalado. PGlite usa una sola conexión: la carrera real entre
// dos avisos simultáneos (FOR UPDATE) se comprueba a mano con dos sesiones de Supabase.
import { readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { beforeAll, describe, expect, it, vi } from 'vitest'

type Pg = {
  query: <T>(text: string, params?: unknown[]) => Promise<{ rows: T[] }>
  exec: (text: string) => Promise<unknown>
}

const holder = vi.hoisted(() => ({ db: null as unknown }))
vi.mock('@/db', () => ({
  get db() {
    return holder.db
  },
}))

const pgliteName = '@electric-sql/pglite'
const pgliteModule = (await import(/* @vite-ignore */ pgliteName).catch(() => null)) as { PGlite: new () => Pg } | null
const hasPglite = pgliteModule !== null

import type { PaymentEvent } from '../payments/types'
import { moduleOrderRepository as orders } from './ModuleOrderRepository'

const sqlFile = hasPglite
  ? readdirSync(resolve(process.cwd(), 'db/sql')).filter((n) => n.endsWith('.sql')).sort().map((name) => readFileSync(resolve(process.cwd(), 'db/sql', name), 'utf8')).join('\n')
  : ''
let client: Pg
let userId = ''
const q = async <T = Record<string, unknown>>(text: string, params: unknown[] = []) => (await client.query<T>(text, params)).rows
const NOW = new Date('2026-11-27T15:00:00Z')
// La base compara `expires_at` con su propio reloj (created_at = now()): el vencimiento debe ser relativo al reloj REAL,
// no a NOW. Una fecha fija haría fallar la prueba en cuanto el tiempo real la pasara.
const inOneDay = () => new Date(Date.now() + 24 * 3600_000)
const LATER = new Date('2026-11-27T15:00:30Z')

const newOrg = async () =>
  (await q<{ id: string }>(`insert into organizations(name, slug) values ('Org', $1) returning id`, [`s-${Math.random().toString(36).slice(2)}`]))[0].id
const addModule = (org: string, key: string, over: { enabled?: boolean; paidUntil?: string | null } = {}) =>
  q(`insert into organization_modules(organization_id, module_key, enabled, paid_until) values ($1,$2,$3,$4)`, [org, key, over.enabled ?? true, over.paidUntil ?? null])
const modulesOf = async (org: string) =>
  Object.fromEntries((await q<{ module_key: string; enabled: boolean; iso: string | null }>(
    `select module_key, enabled, to_char(paid_until at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS"Z"') iso from organization_modules where organization_id=$1 order by module_key, created_at`, [org],
  )).map((r) => [r.module_key, { enabled: r.enabled, paidUntil: r.iso }]))
const orderRow = async (id: string) => (await q<{ status: string; paid_at: string | null; provider_reference: string | null }>(`select status, paid_at, provider_reference from module_orders where id=$1`, [id]))[0]

const item = (module: string, unitPrice: number, months = 1) => ({ module, name: module.toUpperCase(), unitPrice, amount: unitPrice * months })
const newOrder = (org: string, over: Partial<{ items: ReturnType<typeof item>[]; months: number; total: number; provider: string }> = {}) => {
  const months = over.months ?? 1
  const items = over.items ?? [item('pos', 10000, months)]
  return orders.create({
    organizationId: org, currency: 'CLP', totalAmount: over.total ?? items.reduce((s, i) => s + i.amount, 0), months, items,
    provider: over.provider ?? 'fake', createdBy: userId, expiresAt: inOneDay(),
  })
}
const eventFor = (order: { id: string; totalAmount: number; currency: string; provider: string }, over: Partial<PaymentEvent> = {}): PaymentEvent => ({
  provider: order.provider, reference: `ref-${order.id}`, orderId: order.id, outcome: 'approved', amount: order.totalAmount, currency: order.currency, ...over,
})

describe.skipIf(!hasPglite)('ModuleOrderRepository contra Postgres real', () => {
  beforeAll(async () => {
    const { PGlite } = pgliteModule!
    const { drizzle } = await import('drizzle-orm/pglite')
    client = new PGlite()
    await client.exec(`
      create schema auth; create table auth.users (id uuid primary key default gen_random_uuid());
      create table public.organizations (id uuid primary key default gen_random_uuid(), name text not null, slug text not null unique, owner_user_id uuid,
        legal_name text, tax_id text, business_activity text, address text, commune text, region text, phone text, contact_email text,
        created_at timestamptz not null default now(), updated_at timestamptz not null default now());
      create table public.organization_modules (id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations(id) on delete cascade,
        module_key text not null, enabled boolean not null default true, settings jsonb not null default '{}'::jsonb,
        created_at timestamptz not null default now());
      create table public.products (id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations(id) on delete cascade,
        category_id uuid, sku text not null, barcode text, name text not null, description text, unit text not null default 'un',
        price numeric(14,2) not null default 0, cost numeric(14,2) not null default 0, min_stock numeric(14,3) not null default 0,
        track_stock boolean not null default true, active boolean not null default true,
        created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
        unique (organization_id, id), unique (organization_id, sku));
      create table public.stock_movements (id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations(id) on delete cascade,
        product_id uuid not null, type text not null check (type in ('in','out','adjustment')), delta numeric(14,3) not null, reason text, created_by uuid,
        created_at timestamptz not null default now(),
        foreign key (organization_id, product_id) references public.products(organization_id, id),
        check (((type = 'in' and delta > 0) or (type = 'out' and delta < 0) or (type = 'adjustment' and delta <> 0))));`)
    await client.exec(sqlFile)
    userId = (await q<{ id: string }>(`insert into auth.users default values returning id`))[0].id
    holder.db = drizzle({ client: client as never })
  })

  describe('crear y consultar', () => {
    it('crea una orden pendiente con la foto de lo cobrado', async () => {
      const org = await newOrg()
      const order = await newOrder(org, { items: [item('pos', 14990), item('gestion', 9990)] })
      expect(order).toMatchObject({ organizationId: org, status: 'pending', currency: 'CLP', totalAmount: 24980, months: 1, provider: 'fake', providerReference: null, paidAt: null })
      expect(order.items.map((i) => i.module)).toEqual(['pos', 'gestion'])
      expect(order.expiresAt).toBeInstanceOf(Date)
      expect(await orders.findById(order.id)).toEqual(order)
    })

    it('findById devuelve undefined si no existe', async () => {
      expect(await orders.findById('00000000-0000-4000-8000-000000000000')).toBeUndefined()
    })

    it('la referencia del proveedor se guarda una vez y solo en una orden pendiente', async () => {
      const order = await newOrder(await newOrg())
      await orders.setProviderReference(order.id, 'tx-1')
      expect((await orderRow(order.id)).provider_reference).toBe('tx-1')
      // Drizzle envuelve el error de Postgres: el mensaje de la base viaja en `cause`
      await expect(orders.setProviderReference(order.id, 'tx-2')).rejects.toMatchObject({ cause: { message: expect.stringMatching(/referencia del proveedor/) } })
    })

    it('cancelar cierra solo una orden pendiente', async () => {
      const org = await newOrg()
      const a = await newOrder(org)
      await orders.cancel(a.id)
      expect((await orderRow(a.id)).status).toBe('canceled')

      const b = await newOrder(org)
      await orders.settle(eventFor(b), NOW)
      await orders.cancel(b.id) // ya pagada: no cambia
      expect((await orderRow(b.id)).status).toBe('paid')
    })

    it('findRecent lista las de la empresa, de la más nueva a la más antigua, con límite', async () => {
      const org = await newOrg()
      const other = await newOrg()
      const first = await newOrder(org)
      const second = await newOrder(org)
      const third = await newOrder(org)
      await newOrder(other)

      expect((await orders.findRecent(org, 10)).map((o) => o.id)).toEqual([third.id, second.id, first.id])
      expect((await orders.findRecent(org, 2)).map((o) => o.id)).toEqual([third.id, second.id])
      expect(await orders.findRecent(await newOrg(), 10)).toEqual([])
    })
  })

  describe('pago aprobado', () => {
    it('paga la orden y activa el módulo desde el momento del pago', async () => {
      const org = await newOrg()
      const order = await newOrder(org)
      const result = await orders.settle(eventFor(order), NOW)

      expect(result).toEqual({ result: 'activated', paidAt: NOW, activated: [{ module: 'pos', paidUntil: new Date('2026-12-27T15:00:00Z') }] })
      expect(await orderRow(order.id)).toMatchObject({ status: 'paid', provider_reference: `ref-${order.id}` })
      expect(await modulesOf(org)).toEqual({ pos: { enabled: true, paidUntil: '2026-12-27T15:00:00Z' } })
    })

    it('varios módulos y varios meses en la misma orden', async () => {
      const org = await newOrg()
      const order = await newOrder(org, { months: 3, items: [item('pos', 10000, 3), item('finanzas', 5000, 3)] })
      const result = await orders.settle(eventFor(order), NOW)
      expect(result).toMatchObject({ result: 'activated' })
      expect(await modulesOf(org)).toEqual({
        pos: { enabled: true, paidUntil: '2027-02-27T15:00:00Z' },
        finanzas: { enabled: true, paidUntil: '2027-02-27T15:00:00Z' },
      })
    })

    it('renovar con tiempo por delante suma a continuación', async () => {
      const org = await newOrg()
      await addModule(org, 'pos', { paidUntil: '2026-12-10T12:00:00Z' })
      await orders.settle(eventFor(await newOrder(org)), NOW)
      expect((await modulesOf(org)).pos.paidUntil).toBe('2027-01-10T12:00:00Z')
    })

    it('renovar uno ya vencido cuenta desde el pago, y no crea una fila nueva', async () => {
      const org = await newOrg()
      await addModule(org, 'pos', { paidUntil: '2026-10-01T00:00:00Z' })
      await orders.settle(eventFor(await newOrder(org)), NOW)
      expect(await q(`select 1 from organization_modules where organization_id=$1`, [org])).toHaveLength(1)
      expect((await modulesOf(org)).pos.paidUntil).toBe('2026-12-27T15:00:00Z')
    })

    it('reactiva un módulo apagado, contando desde el pago', async () => {
      const org = await newOrg()
      await addModule(org, 'pos', { enabled: false, paidUntil: '2027-06-01T00:00:00Z' })
      await orders.settle(eventFor(await newOrder(org)), NOW)
      expect((await modulesOf(org)).pos).toEqual({ enabled: true, paidUntil: '2026-12-27T15:00:00Z' })
    })

    it('un módulo sin vencimiento no se vuelve temporal por pagar', async () => {
      const org = await newOrg()
      await addModule(org, 'pos', { paidUntil: null })
      const result = await orders.settle(eventFor(await newOrder(org)), NOW)
      expect(result).toEqual({ result: 'activated', paidAt: NOW, activated: [{ module: 'pos', paidUntil: null }] })
      expect((await modulesOf(org)).pos).toEqual({ enabled: true, paidUntil: null })
    })

    it('con filas repetidas renueva solo la que más dura', async () => {
      const org = await newOrg()
      await addModule(org, 'pos', { paidUntil: '2026-10-01T00:00:00Z' })
      await addModule(org, 'pos', { paidUntil: '2026-12-20T00:00:00Z' })
      await orders.settle(eventFor(await newOrder(org)), NOW)
      const rows = await q<{ iso: string }>(`select to_char(paid_until at time zone 'UTC','YYYY-MM-DD') iso from organization_modules where organization_id=$1 order by paid_until`, [org])
      expect(rows.map((r) => r.iso)).toEqual(['2026-10-01', '2027-01-20'])
    })

    it('solo toca la empresa de la orden', async () => {
      const a = await newOrg()
      const b = await newOrg()
      await addModule(b, 'pos', { paidUntil: '2026-12-10T12:00:00Z' })
      await orders.settle(eventFor(await newOrder(a)), NOW)
      expect(await modulesOf(b)).toEqual({ pos: { enabled: true, paidUntil: '2026-12-10T12:00:00Z' } })
      expect(Object.keys(await modulesOf(a))).toEqual(['pos'])
    })

    it('ignora un módulo que no se vende, pero paga la orden', async () => {
      const org = await newOrg()
      const order = await newOrder(org, { total: 10000, items: [item('pos', 5000), { module: 'hacker', name: 'X', unitPrice: 5000, amount: 5000 }] })
      const result = await orders.settle(eventFor(order), NOW)
      expect(result).toMatchObject({ result: 'activated', activated: [{ module: 'pos' }] })
      expect(Object.keys(await modulesOf(org))).toEqual(['pos'])
    })

    it('si el aviso llega antes de guardar la referencia, la toma del aviso', async () => {
      const order = await newOrder(await newOrg())
      expect(order.providerReference).toBeNull()
      await orders.settle(eventFor(order, { reference: 'desde-el-aviso' }), NOW)
      expect((await orderRow(order.id)).provider_reference).toBe('desde-el-aviso')
    })

    it('acepta un pago que llega después de la hora de vencimiento de la orden', async () => {
      const org = await newOrg()
      const order = await newOrder(org)
      const lateButPaid = new Date(NOW.getTime() + 3 * 24 * 3600_000)
      expect(await orders.settle(eventFor(order), lateButPaid)).toMatchObject({ result: 'activated' })
    })
  })

  describe('idempotencia', () => {
    it('repetir el mismo aviso no extiende el módulo dos veces', async () => {
      const org = await newOrg()
      const order = await newOrder(org)
      await orders.settle(eventFor(order), NOW)
      const again = await orders.settle(eventFor(order), LATER)
      const third = await orders.settle(eventFor(order), LATER)

      expect(again).toEqual({ result: 'already_processed' })
      expect(third).toEqual({ result: 'already_processed' })
      expect((await modulesOf(org)).pos.paidUntil).toBe('2026-12-27T15:00:00Z') // un solo mes, no tres
      expect(await orderRow(order.id)).toMatchObject({ status: 'paid' })
      expect((await orderRow(order.id)).paid_at).not.toBeNull()
    })

    it('el aviso repetido no cambia la fecha de pago registrada', async () => {
      const order = await newOrder(await newOrg())
      await orders.settle(eventFor(order), NOW)
      const [before] = await q<{ paid_at: string }>(`select paid_at from module_orders where id=$1`, [order.id])
      await orders.settle(eventFor(order), LATER)
      const [after] = await q<{ paid_at: string }>(`select paid_at from module_orders where id=$1`, [order.id])
      expect(after.paid_at).toEqual(before.paid_at)
    })

    it('dos órdenes distintas sí se acumulan (cada una es un pago)', async () => {
      const org = await newOrg()
      await orders.settle(eventFor(await newOrder(org)), NOW)
      await orders.settle(eventFor(await newOrder(org)), LATER)
      expect((await modulesOf(org)).pos.paidUntil).toBe('2027-01-27T15:00:00Z')
    })
  })

  describe('pago rechazado y casos raros', () => {
    it('un pago rechazado deja la orden fallida y no activa nada', async () => {
      const org = await newOrg()
      const order = await newOrder(org)
      expect(await orders.settle(eventFor(order, { outcome: 'rejected' }), NOW)).toEqual({ result: 'rejected' })
      expect(await orderRow(order.id)).toMatchObject({ status: 'failed', paid_at: null })
      expect(await modulesOf(org)).toEqual({})
    })

    it('un rechazo repetido no hace nada', async () => {
      const order = await newOrder(await newOrg())
      await orders.settle(eventFor(order, { outcome: 'rejected' }), NOW)
      expect(await orders.settle(eventFor(order, { outcome: 'rejected' }), LATER)).toEqual({ result: 'already_processed' })
    })

    it('un rechazo tardío no deshace un pago ya aprobado', async () => {
      const org = await newOrg()
      const order = await newOrder(org)
      await orders.settle(eventFor(order), NOW)
      expect(await orders.settle(eventFor(order, { outcome: 'rejected' }), LATER)).toEqual({ result: 'already_processed' })
      expect(await orderRow(order.id)).toMatchObject({ status: 'paid' })
      expect((await modulesOf(org)).pos.enabled).toBe(true)
    })

    it('un pago aprobado para una orden ya fallida requiere revisión y no activa nada', async () => {
      const org = await newOrg()
      const order = await newOrder(org)
      await orders.settle(eventFor(order, { outcome: 'rejected' }), NOW)
      expect(await orders.settle(eventFor(order), LATER)).toEqual({ result: 'needs_review', status: 'failed' })
      expect(await modulesOf(org)).toEqual({})
      expect((await orderRow(order.id)).status).toBe('failed')
    })

    it('un pago aprobado para una orden cancelada también requiere revisión', async () => {
      const org = await newOrg()
      const order = await newOrder(org)
      await orders.cancel(order.id)
      expect(await orders.settle(eventFor(order), NOW)).toEqual({ result: 'needs_review', status: 'canceled' })
      expect(await modulesOf(org)).toEqual({})
    })

    it('una orden que no existe', async () => {
      const order = await newOrder(await newOrg())
      expect(await orders.settle(eventFor(order, { orderId: '00000000-0000-4000-8000-000000000000' }), NOW)).toEqual({ result: 'not_found' })
    })
  })

  describe('defensa: avisos que no coinciden', () => {
    const attempt = async (over: Partial<PaymentEvent>) => {
      const org = await newOrg()
      const order = await newOrder(org)
      await orders.setProviderReference(order.id, `ref-${order.id}`)
      const result = await orders.settle(eventFor(order, over), NOW)
      return { result, org, order, status: (await orderRow(order.id)).status, modules: await modulesOf(org) }
    }

    it.each([
      ['un monto menor', { amount: 9999 }, /monto/],
      ['un monto mayor', { amount: 10001 }, /monto/],
      ['otra moneda', { currency: 'USD' }, /moneda/],
      ['otro proveedor', { provider: 'flow' }, /proveedor/],
      ['otra referencia', { reference: 'ref-de-otro-pago' }, /referencia/],
    ])('%s: no activa nada y la orden sigue pendiente', async (_name, over, reason) => {
      const { result, status, modules } = await attempt(over)
      expect(result).toMatchObject({ result: 'mismatch', reason: expect.stringMatching(reason) })
      expect(status).toBe('pending')
      expect(modules).toEqual({})
    })

    it('después de un aviso falso, el aviso verdadero sí funciona', async () => {
      const org = await newOrg()
      const order = await newOrder(org)
      await orders.settle(eventFor(order, { amount: 1 }), NOW)
      expect(await orders.settle(eventFor(order), LATER)).toMatchObject({ result: 'activated' })
    })
  })

  describe('atomicidad', () => {
    const installFailure = () =>
      client.exec(`
        create or replace function public.fail_on_finanzas() returns trigger language plpgsql as $f$
        begin if new.module_key = 'finanzas' then raise exception 'falla simulada'; end if; return new; end $f$;
        drop trigger if exists fail_on_finanzas_trg on public.organization_modules;
        create trigger fail_on_finanzas_trg before insert on public.organization_modules for each row execute function public.fail_on_finanzas();
      `)
    const removeFailure = () => client.exec(`drop trigger if exists fail_on_finanzas_trg on public.organization_modules;`)

    it('si falla la activación del segundo módulo no queda nada a medias, y el reintento funciona', async () => {
      const org = await newOrg()
      const order = await newOrder(org, { items: [item('pos', 10000), item('finanzas', 5000)] })

      await installFailure()
      try {
        await expect(orders.settle(eventFor(order), NOW)).rejects.toThrow()
        // "pos" se alcanzó a insertar antes del fallo: la transacción lo deshace junto con el pago de la orden
        expect(await modulesOf(org)).toEqual({})
        expect(await orderRow(order.id)).toMatchObject({ status: 'pending', paid_at: null, provider_reference: null })
      } finally {
        await removeFailure()
      }

      // El proveedor reintenta el aviso y esta vez todo se aplica una sola vez
      expect(await orders.settle(eventFor(order), LATER)).toMatchObject({ result: 'activated' })
      expect(await modulesOf(org)).toEqual({
        pos: { enabled: true, paidUntil: '2026-12-27T15:00:30Z' },
        finanzas: { enabled: true, paidUntil: '2026-12-27T15:00:30Z' },
      })
      expect((await orderRow(order.id)).status).toBe('paid')
    })

    it('un fallo al renovar un módulo existente tampoco deja la fecha movida', async () => {
      const org = await newOrg()
      await addModule(org, 'pos', { paidUntil: '2026-12-10T12:00:00Z' })
      const order = await newOrder(org, { items: [item('pos', 10000), item('finanzas', 5000)] })
      await installFailure()
      try {
        await expect(orders.settle(eventFor(order), NOW)).rejects.toThrow()
      } finally {
        await removeFailure()
      }
      expect((await modulesOf(org)).pos.paidUntil).toBe('2026-12-10T12:00:00Z') // intacta
      expect((await orderRow(order.id)).status).toBe('pending')
    })
  })
})
