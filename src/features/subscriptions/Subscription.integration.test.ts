// SQL de 005_module_payments.sql contra Postgres real (PGlite): restricciones, trigger de protección y cascadas.
// Se salta solo si @electric-sql/pglite no está instalado.
import { readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { beforeAll, describe, expect, it } from 'vitest'

type Pg = {
  query: <T>(text: string, params?: unknown[]) => Promise<{ rows: T[] }>
  exec: (text: string) => Promise<unknown>
}

const pgliteName = '@electric-sql/pglite'
const pgliteModule = (await import(/* @vite-ignore */ pgliteName).catch(() => null)) as { PGlite: new () => Pg } | null
const hasPglite = pgliteModule !== null

const sqlDir = resolve(process.cwd(), 'db/sql')
const sqlFiles = hasPglite ? readdirSync(sqlDir).filter((n) => n.endsWith('.sql')).sort() : []
const sqlOf = (name: string) => readFileSync(resolve(sqlDir, name), 'utf8')

let client: Pg
let userId = ''
const q = async <T = Record<string, unknown>>(text: string, params: unknown[] = []) => (await client.query<T>(text, params)).rows

const newOrg = async () =>
  (await q<{ id: string }>(`insert into organizations(name, slug) values ('Org', $1) returning id`, [`s-${Math.random().toString(36).slice(2)}`]))[0].id

type OrderOver = Partial<{
  status: string; currency: string; total: number; months: number; items: string; provider: string
  reference: string | null; expiresIn: string; paidAt: string | null; createdBy: string | null
}>
const insertOrder = async (org: string, over: OrderOver = {}) =>
  (await q<{ id: string }>(
    `insert into module_orders(organization_id, status, currency, total_amount, months, items, provider, provider_reference, created_by, expires_at, paid_at)
     values ($1,$2,$3,$4,$5,$6::jsonb,$7,$8,$9, now() + $10::interval, $11) returning id`,
    [
      org, over.status ?? 'pending', over.currency ?? 'CLP', over.total ?? 24980, over.months ?? 1,
      over.items ?? JSON.stringify([{ module: 'pos', name: 'POS', unitPrice: 14990, amount: 14990 }]),
      over.provider ?? 'fake', over.reference ?? null, over.createdBy === undefined ? userId : over.createdBy,
      over.expiresIn ?? '1 day', over.paidAt ?? null,
    ],
  ))[0].id

describe.skipIf(!hasPglite)('005_module_payments.sql contra Postgres real', () => {
  beforeAll(async () => {
    const { PGlite } = pgliteModule!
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
    await client.exec(sqlFiles.map(sqlOf).join('\n'))
    userId = (await q<{ id: string }>(`insert into auth.users default values returning id`))[0].id
  })

  it('el archivo 005 existe y se puede aplicar dos veces (idempotente)', async () => {
    expect(sqlFiles).toContain('005_module_payments.sql')
    await expect(client.exec(sqlOf('005_module_payments.sql'))).resolves.not.toThrow()
  })

  describe('organization_modules.paid_until', () => {
    it('es opcional: una empresa existente (sin fecha) queda sin vencimiento', async () => {
      const org = await newOrg()
      await q(`insert into organization_modules(organization_id, module_key) values ($1,'pos')`, [org])
      const [row] = await q<{ paid_until: string | null; enabled: boolean }>(`select paid_until, enabled from organization_modules where organization_id=$1`, [org])
      expect(row.paid_until).toBeNull()
      expect(row.enabled).toBe(true)
    })

    it('guarda una fecha con zona horaria y se puede actualizar', async () => {
      const org = await newOrg()
      await q(`insert into organization_modules(organization_id, module_key, paid_until) values ($1,'pos','2026-12-10T12:00:00Z')`, [org])
      await q(`update organization_modules set paid_until='2027-01-10T12:00:00Z' where organization_id=$1`, [org])
      const [row] = await q<{ iso: string }>(`select to_char(paid_until at time zone 'UTC','YYYY-MM-DD"T"HH24:MI') iso from organization_modules where organization_id=$1`, [org])
      expect(row.iso).toBe('2027-01-10T12:00')
    })
  })

  describe('module_orders · restricciones', () => {
    it('una orden válida nace pendiente, con fecha de creación y sin pago', async () => {
      const org = await newOrg()
      const id = await insertOrder(org)
      const [row] = await q<{ status: string; paid_at: string | null; provider_reference: string | null }>(`select status, paid_at, provider_reference from module_orders where id=$1`, [id])
      expect(row).toEqual({ status: 'pending', paid_at: null, provider_reference: null })
    })

    it('rechaza un estado que no existe', async () => {
      await expect(insertOrder(await newOrg(), { status: 'refunded' })).rejects.toThrow(/module_orders_status_check/)
    })

    it.each([0, -1000])('rechaza un total de %s (una orden sin monto no existe)', async (total) => {
      await expect(insertOrder(await newOrg(), { total })).rejects.toThrow(/module_orders_total_check/)
    })

    it.each([0, 13, -1])('rechaza %s meses', async (months) => {
      await expect(insertOrder(await newOrg(), { months })).rejects.toThrow(/module_orders_months_check/)
    })

    it.each([[1], [12]])('acepta %s meses (los extremos)', async (months) => {
      await expect(insertOrder(await newOrg(), { months })).resolves.toBeTruthy()
    })

    it.each([['[]'], ['{}'], ['"pos"'], ['null']])('rechaza items que no sean una lista con elementos: %s', async (items) => {
      await expect(insertOrder(await newOrg(), { items })).rejects.toThrow(/module_orders_items_check|not-null/)
    })

    it.each([['clp'], ['CL'], ['PESOS'], ['']])('rechaza la moneda "%s"', async (currency) => {
      await expect(insertOrder(await newOrg(), { currency })).rejects.toThrow(/module_orders_currency_check/)
    })

    it('rechaza un proveedor vacío', async () => {
      await expect(insertOrder(await newOrg(), { provider: '   ' })).rejects.toThrow(/module_orders_provider_check/)
    })

    it('rechaza una orden que vence antes de crearse', async () => {
      await expect(insertOrder(await newOrg(), { expiresIn: '-1 hour' })).rejects.toThrow(/module_orders_expiry_check/)
    })

    it('una orden pagada necesita fecha de pago, y una pendiente no puede tenerla', async () => {
      const org = await newOrg()
      await expect(insertOrder(org, { status: 'paid' })).rejects.toThrow(/module_orders_paid_at_check/)
      await expect(insertOrder(org, { status: 'pending', paidAt: '2026-11-27T10:00:00Z' })).rejects.toThrow(/module_orders_paid_at_check/)
      await expect(insertOrder(org, { status: 'paid', paidAt: '2026-11-27T10:00:00Z' })).resolves.toBeTruthy()
    })

    it('exige empresa existente', async () => {
      await expect(insertOrder('00000000-0000-4000-8000-000000000000')).rejects.toThrow(/foreign key|violates/)
    })
  })

  describe('module_orders · protección (trigger)', () => {
    it.each([
      ['el monto', `total_amount = 1`],
      ['los meses', `months = 2`],
      ['la moneda', `currency = 'USD'`],
      ['los módulos cobrados', `items = '[{"module":"gestion","name":"x","unitPrice":1,"amount":1}]'::jsonb`],
      ['el proveedor', `provider = 'otro'`],
      ['la fecha de vencimiento', `expires_at = expires_at + interval '1 day'`],
      ['la fecha de creación', `created_at = created_at - interval '1 day'`],
      ['quién la creó', `created_by = null`],
    ])('no se puede cambiar %s de una orden', async (_name, set) => {
      const id = await insertOrder(await newOrg())
      await expect(q(`update module_orders set ${set} where id=$1`, [id])).rejects.toThrow(/no se puede modificar/)
    })

    it('no se puede pasar una orden a otra empresa', async () => {
      const id = await insertOrder(await newOrg())
      await expect(q(`update module_orders set organization_id=$2 where id=$1`, [id, await newOrg()])).rejects.toThrow(/no se puede modificar/)
    })

    it('no se puede eliminar una orden, ni pendiente ni pagada', async () => {
      const org = await newOrg()
      const pending = await insertOrder(org)
      const paid = await insertOrder(org, { status: 'paid', paidAt: '2026-11-27T10:00:00Z' })
      await expect(q(`delete from module_orders where id=$1`, [pending])).rejects.toThrow(/no se puede eliminar/)
      await expect(q(`delete from module_orders where id=$1`, [paid])).rejects.toThrow(/no se puede eliminar/)
    })

    it.each([
      ['paid', `paid_at = now()`],
      ['failed', `paid_at = null`],
      ['expired', `paid_at = null`],
      ['canceled', `paid_at = null`],
    ])('una orden pendiente puede pasar a %s', async (status, extra) => {
      const id = await insertOrder(await newOrg())
      await q(`update module_orders set status=$2, ${extra} where id=$1`, [id, status])
      expect((await q<{ status: string }>(`select status from module_orders where id=$1`, [id]))[0].status).toBe(status)
    })

    it.each([
      ['paid', 'failed', `paid_at = null`],
      ['paid', 'canceled', `paid_at = null`],
      ['failed', 'paid', `paid_at = now()`],
      ['expired', 'paid', `paid_at = now()`],
      ['canceled', 'pending', `paid_at = null`],
    ])('una orden %s no vuelve a %s: un estado final no cambia', async (from, to, extra) => {
      const id = await insertOrder(await newOrg(), from === 'paid' ? { status: 'paid', paidAt: '2026-11-27T10:00:00Z' } : { status: from })
      await expect(q(`update module_orders set status=$2, ${extra} where id=$1`, [id, to])).rejects.toThrow(/ya está cerrada/)
    })

    it('una orden cerrada no acepta ningún cambio, ni siquiera sin tocar el estado', async () => {
      const id = await insertOrder(await newOrg(), { status: 'paid', paidAt: '2026-11-27T10:00:00Z' })
      await expect(q(`update module_orders set provider_reference='x' where id=$1`, [id])).rejects.toThrow(/ya está cerrada/)
      await expect(q(`update module_orders set paid_at = now() where id=$1`, [id])).rejects.toThrow(/ya está cerrada/)
    })
  })

  describe('module_orders · referencia del proveedor', () => {
    it('se puede asignar una vez a una orden pendiente, y no cambiar después', async () => {
      const id = await insertOrder(await newOrg())
      await q(`update module_orders set provider_reference='tx-1' where id=$1`, [id])
      await expect(q(`update module_orders set provider_reference='tx-2' where id=$1`, [id])).rejects.toThrow(/referencia del proveedor/)
      await expect(q(`update module_orders set provider_reference=null where id=$1`, [id])).rejects.toThrow(/referencia del proveedor/)
      await q(`update module_orders set provider_reference='tx-1' where id=$1`, [id]) // repetir el mismo valor no es un cambio
    })

    it('llega junto con la confirmación del pago', async () => {
      const id = await insertOrder(await newOrg())
      await q(`update module_orders set status='paid', paid_at=now(), provider_reference='tx-9' where id=$1`, [id])
      const [row] = await q<{ status: string; provider_reference: string }>(`select status, provider_reference from module_orders where id=$1`, [id])
      expect(row).toEqual({ status: 'paid', provider_reference: 'tx-9' })
    })

    it('la misma referencia del mismo proveedor no se puede usar en dos órdenes (confirmación idempotente)', async () => {
      const org = await newOrg()
      await insertOrder(org, { provider: 'flow', reference: 'dup-1' })
      await expect(insertOrder(org, { provider: 'flow', reference: 'dup-1' })).rejects.toThrow(/module_orders_provider_ref_key|unique|duplicate/)
      await expect(insertOrder(org, { provider: 'webpay', reference: 'dup-1' })).resolves.toBeTruthy()
    })

    it('muchas órdenes sin referencia todavía conviven', async () => {
      const org = await newOrg()
      await insertOrder(org)
      await expect(insertOrder(org)).resolves.toBeTruthy()
      await expect(insertOrder(org)).resolves.toBeTruthy()
    })
  })

  describe('module_orders · cascadas y seguridad', () => {
    it('al borrar la empresa se borran sus órdenes, también las pagadas', async () => {
      const org = await newOrg()
      await insertOrder(org)
      await insertOrder(org, { status: 'paid', paidAt: '2026-11-27T10:00:00Z' })
      await q(`delete from organizations where id=$1`, [org])
      expect(await q(`select 1 from module_orders where organization_id=$1`, [org])).toEqual([])
    })

    it('al borrar un usuario sus órdenes se conservan, sin autor', async () => {
      const org = await newOrg()
      const author = (await q<{ id: string }>(`insert into auth.users default values returning id`))[0].id
      const paid = await insertOrder(org, { status: 'paid', paidAt: '2026-11-27T10:00:00Z', createdBy: author })
      await q(`delete from auth.users where id=$1`, [author])
      const [row] = await q<{ created_by: string | null; status: string }>(`select created_by, status from module_orders where id=$1`, [paid])
      expect(row).toEqual({ created_by: null, status: 'paid' })
    })

    it('tiene RLS activado y ninguna política: solo el servidor la toca', async () => {
      const [table] = await q<{ relrowsecurity: boolean }>(`select relrowsecurity from pg_class where oid = 'public.module_orders'::regclass`)
      expect(table.relrowsecurity).toBe(true)
      expect(await q(`select 1 from pg_policies where tablename='module_orders'`)).toEqual([])
    })

    it('la consulta de órdenes pendientes por vencer usa el índice parcial sin fallar', async () => {
      const org = await newOrg()
      await insertOrder(org, { expiresIn: '1 minute' })
      const rows = await q<{ id: string }>(`select id from module_orders where status='pending' and expires_at < now() + interval '1 hour' and organization_id=$1`, [org])
      expect(rows).toHaveLength(1)
    })
  })
})
