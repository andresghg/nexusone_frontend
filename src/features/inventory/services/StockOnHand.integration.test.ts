// Saldo de stock guardado en el producto (db/sql/010) contra Postgres real (PGlite). Se salta si PGlite no está instalado.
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

import { productRepository } from './ProductRepository'
import { stockRepository } from './StockRepository'

const sqlFiles = hasPglite
  ? readdirSync(resolve(process.cwd(), 'db/sql')).filter((n) => n.endsWith('.sql')).sort()
  : []
const readSql = (name: string) => readFileSync(resolve(process.cwd(), 'db/sql', name), 'utf8')

let client: Pg
const q = async <T = Record<string, unknown>>(text: string, params: unknown[] = []) => (await client.query<T>(text, params)).rows
const newOrg = async () =>
  (await q<{ id: string }>(`insert into organizations(name, slug) values ('Org', $1) returning id`, [`s-${Math.random().toString(36).slice(2)}`]))[0].id
const newProduct = async (org: string, over: { minStock?: number; trackStock?: boolean } = {}) =>
  (await q<{ id: string }>(
    `insert into products(organization_id, sku, name, min_stock, track_stock) values ($1, $2, 'Producto', $3, $4) returning id`,
    [org, `sku-${Math.random().toString(36).slice(2)}`, over.minStock ?? 0, over.trackStock ?? true],
  ))[0].id
const move = (org: string, product: string, type: 'in' | 'out' | 'adjustment', delta: number) =>
  q(`insert into stock_movements(organization_id, product_id, type, delta) values ($1,$2,$3,$4)`, [org, product, type, delta])
const onHand = async (product: string) => Number((await q<{ s: string }>(`select stock_on_hand s from products where id = $1`, [product]))[0].s)
const realSum = async (product: string) => Number((await q<{ s: string }>(`select coalesce(sum(delta),0) s from stock_movements where product_id = $1`, [product]))[0].s)

describe.skipIf(!hasPglite)('stock_on_hand (migración 010) contra Postgres real', () => {
  beforeAll(async () => {
    const { PGlite } = pgliteModule!
    const { drizzle } = await import('drizzle-orm/pglite')
    client = new PGlite()
    // Esqueleto SIN stock_on_hand: la migración 010 debe agregarla (como en la base real) y calcular el saldo inicial
    await client.exec(`
      create schema auth; create table auth.users (id uuid primary key default gen_random_uuid());
      create table public.organizations (id uuid primary key default gen_random_uuid(), name text not null, slug text not null unique, owner_user_id uuid,
        legal_name text, tax_id text, business_activity text, address text, commune text, region text, phone text, contact_email text,
        created_at timestamptz not null default now(), updated_at timestamptz not null default now());
      create table public.product_categories (id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations(id) on delete cascade,
        name text not null, created_at timestamptz not null default now(), unique (organization_id, id), unique (organization_id, name));
      create table public.organization_modules (id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations(id) on delete cascade,
        module_key text not null, enabled boolean not null default true, settings jsonb not null default '{}'::jsonb, created_at timestamptz not null default now());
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

    // Datos que ya existían ANTES de la migración 010: el saldo inicial tiene que salir de sus movimientos
    const orgRow = await client.query<{ id: string }>(`insert into organizations(name, slug) values ('Antigua', 'antigua') returning id`)
    const org = orgRow.rows[0].id
    const prod = (await client.query<{ id: string }>(`insert into products(organization_id, sku, name) values ($1,'viejo','Viejo') returning id`, [org])).rows[0].id
    await client.query(`insert into stock_movements(organization_id, product_id, type, delta) values ($1,$2,'in',10), ($1,$2,'out',-3)`, [org, prod])
    await client.query(`insert into products(organization_id, sku, name) values ($1,'sin-movimientos','Sin movimientos')`, [org])

    for (const name of sqlFiles) await client.exec(readSql(name))
    holder.db = drizzle({ client: client as never })
  })

  it('el saldo inicial se calcula de los movimientos que ya existían (y 0 si no hay)', async () => {
    const rows = await q<{ sku: string; s: string }>(`select sku, stock_on_hand s from products where sku in ('viejo','sin-movimientos') order by sku`)
    expect(rows.map((r) => [r.sku, Number(r.s)])).toEqual([['sin-movimientos', 0], ['viejo', 7]])
  })

  it('cada movimiento nuevo actualiza el saldo del producto', async () => {
    const org = await newOrg()
    const p = await newProduct(org)
    await move(org, p, 'in', 20)
    expect(await onHand(p)).toBe(20)
    await move(org, p, 'out', -5.5)
    await move(org, p, 'adjustment', -1)
    expect(await onHand(p)).toBe(13.5)
    expect(await onHand(p)).toBe(await realSum(p))
  })

  it('un movimiento de un producto no toca el saldo de otro (ni de otra empresa)', async () => {
    const orgA = await newOrg()
    const orgB = await newOrg()
    const a = await newProduct(orgA)
    const b = await newProduct(orgB)
    await move(orgA, a, 'in', 4)
    expect(await onHand(a)).toBe(4)
    expect(await onHand(b)).toBe(0)
  })

  it('si un movimiento se borra o se corrige, el saldo sigue igual a la suma de movimientos', async () => {
    const org = await newOrg()
    const p = await newProduct(org)
    await move(org, p, 'in', 10)
    await move(org, p, 'in', 5)
    const [{ id }] = await q<{ id: string }>(`select id from stock_movements where product_id = $1 and delta = 5`, [p])
    await q(`update stock_movements set delta = 8 where id = $1`, [id])
    expect(await onHand(p)).toBe(18)
    await q(`delete from stock_movements where id = $1`, [id])
    expect(await onHand(p)).toBe(10)
    expect(await onHand(p)).toBe(await realSum(p))
  })

  it('un movimiento rechazado por las reglas de la tabla no deja el saldo cambiado', async () => {
    const org = await newOrg()
    const p = await newProduct(org)
    await move(org, p, 'in', 3)
    await expect(move(org, p, 'in', -3)).rejects.toThrow() // una entrada no puede ser negativa
    expect(await onHand(p)).toBe(3)
  })

  it('la migración se puede ejecutar de nuevo y repara un saldo desviado', async () => {
    const org = await newOrg()
    const p = await newProduct(org)
    await move(org, p, 'in', 6)
    await q(`update products set stock_on_hand = 999 where id = $1`, [p]) // desviado a mano
    await client.exec(readSql('010_stock_on_hand.sql'))
    expect(await onHand(p)).toBe(6)
  })

  it('la lista de productos y el conteo de stock bajo usan el saldo guardado', async () => {
    const org = await newOrg()
    const low = await newProduct(org, { minStock: 5 })
    const ok = await newProduct(org, { minStock: 5 })
    const untracked = await newProduct(org, { minStock: 5, trackStock: false })
    await move(org, low, 'in', 5) // igual al mínimo: cuenta como bajo
    await move(org, ok, 'in', 6)

    const rows = await productRepository.findAll(org, { status: 'all' })
    const byId = Object.fromEntries(rows.map((r) => [r.id, r.stock]))
    expect(byId[low]).toBe(5)
    expect(byId[ok]).toBe(6)
    expect(byId[untracked]).toBe(0)

    expect(await productRepository.getLowStockCount(org)).toBe(1)
    expect((await productRepository.findAll(org, { status: 'all', lowStock: true })).map((r) => r.id)).toEqual([low])
    expect((await productRepository.findPage(org, { status: 'all', lowStock: true }, { page: 1, pageSize: 10 })).total).toBe(1)
  })

  it('un ajuste de stock se decide con el saldo actual y lo deja igual a la suma de movimientos', async () => {
    const org = await newOrg()
    const p = await newProduct(org)
    await move(org, p, 'in', 10)
    const result = await stockRepository.record(org, p, '33333333-3333-3333-3333-333333333333', (state) => {
      expect(state.stock).toBe(10)
      return { ok: true, type: 'out', delta: '-4', reason: 'Venta mostrador' } as never
    })
    expect(result).toMatchObject({ status: 'recorded', stock: 6 })
    expect(await onHand(p)).toBe(6)
    expect(await onHand(p)).toBe(await realSum(p))
  })
})
