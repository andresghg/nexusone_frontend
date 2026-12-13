// Lectura de los módulos de una empresa contra Postgres real (PGlite). Se salta si PGlite no está instalado.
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

import { relations } from '@/db/relations'
import { organizationRepository } from './OrganizationRepository'

const sqlFile = hasPglite
  ? readdirSync(resolve(process.cwd(), 'db/sql')).filter((n) => n.endsWith('.sql')).sort().map((name) => readFileSync(resolve(process.cwd(), 'db/sql', name), 'utf8')).join('\n')
  : ''
let client: Pg
const q = async <T = Record<string, unknown>>(text: string, params: unknown[] = []) => (await client.query<T>(text, params)).rows
const newOrg = async () =>
  (await q<{ id: string }>(`insert into organizations(name, slug) values ('Org', $1) returning id`, [`s-${Math.random().toString(36).slice(2)}`]))[0].id
const addModule = (org: string, key: string, over: { enabled?: boolean; paidUntil?: string | null } = {}) =>
  q(`insert into organization_modules(organization_id, module_key, enabled, paid_until) values ($1,$2,$3,$4)`, [org, key, over.enabled ?? true, over.paidUntil ?? null])

describe.skipIf(!hasPglite)('OrganizationRepository.findModules contra Postgres real', () => {
  beforeAll(async () => {
    const { PGlite } = pgliteModule!
    const { drizzle } = await import('drizzle-orm/pglite')
    client = new PGlite()
    await client.exec(`
      create schema auth; create table auth.users (id uuid primary key default gen_random_uuid());
      create table public.organizations (id uuid primary key default gen_random_uuid(), name text not null, slug text not null unique, owner_user_id uuid,
        legal_name text, tax_id text, business_activity text, address text, commune text, region text, phone text, contact_email text,
        created_at timestamptz not null default now(), updated_at timestamptz not null default now());
      create table public.organization_members (id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations(id) on delete cascade,
        user_id uuid not null, role text not null default 'member', created_at timestamptz not null default now(), unique (organization_id, user_id));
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
    holder.db = drizzle({ client: client as never, relations })
  })

  it('devuelve cada módulo con si está activo y hasta cuándo está pagado', async () => {
    const org = await newOrg()
    await addModule(org, 'pos', { paidUntil: '2026-12-10T12:00:00Z' })
    await addModule(org, 'gestion', { paidUntil: null })
    await addModule(org, 'finanzas', { enabled: false, paidUntil: '2026-11-01T00:00:00Z' })

    const rows = await organizationRepository.findModules(org)
    const byKey = Object.fromEntries(rows.map((r) => [r.moduleKey, r]))
    expect(rows).toHaveLength(3)
    expect(byKey.pos).toEqual({ moduleKey: 'pos', enabled: true, paidUntil: new Date('2026-12-10T12:00:00Z') })
    expect(byKey.gestion).toEqual({ moduleKey: 'gestion', enabled: true, paidUntil: null })
    expect(byKey.finanzas).toEqual({ moduleKey: 'finanzas', enabled: false, paidUntil: new Date('2026-11-01T00:00:00Z') })
  })

  it('la fecha llega como Date (no como texto), lista para calcular la vigencia', async () => {
    const org = await newOrg()
    await addModule(org, 'pos', { paidUntil: '2026-12-10T12:00:00Z' })
    const [row] = await organizationRepository.findModules(org)
    expect(row.paidUntil).toBeInstanceOf(Date)
  })

  it('incluye los apagados: la pantalla necesita saber que existen', async () => {
    const org = await newOrg()
    await addModule(org, 'pos', { enabled: false })
    expect((await organizationRepository.findModules(org)).map((r) => r.enabled)).toEqual([false])
  })

  it('una empresa sin módulos devuelve una lista vacía', async () => {
    expect(await organizationRepository.findModules(await newOrg())).toEqual([])
  })

  it('cada empresa ve solo sus módulos', async () => {
    const a = await newOrg()
    const b = await newOrg()
    await addModule(a, 'pos')
    await addModule(b, 'gestion')
    await addModule(b, 'finanzas')
    expect((await organizationRepository.findModules(a)).map((r) => r.moduleKey)).toEqual(['pos'])
    expect((await organizationRepository.findModules(b)).map((r) => r.moduleKey).sort()).toEqual(['finanzas', 'gestion'])
  })

  it('de punta a punta: lo guardado se convierte en permisos según la vigencia', async () => {
    const { buildModuleAccessMap } = await import('@/features/subscriptions/utils/moduleAccessMap')
    const { resolvePermissionsWithAccess } = await import('@/features/organization/permissions')
    const org = await newOrg()
    await addModule(org, 'pos', { paidUntil: '2026-11-01T00:00:00Z' }) // venció hace casi un mes
    await addModule(org, 'finanzas', { paidUntil: '2026-12-31T00:00:00Z' })
    const access = buildModuleAccessMap(await organizationRepository.findModules(org), new Date('2026-11-27T15:00:00Z'))
    const perms = resolvePermissionsWithAccess('owner', access)
    expect(perms).toContain('pos.facturacion.read')
    expect(perms).not.toContain('pos.facturacion.create')
    expect(perms).toContain('finanzas.reportes.read')
  })
})

describe.skipIf(!hasPglite)('OrganizationRepository · empresas del usuario contra Postgres real', () => {
  const U1 = '11111111-1111-1111-1111-111111111111'
  const U2 = '22222222-2222-2222-2222-222222222222'
  const slugOf = (org: string) => q<{ slug: string }>(`select slug from organizations where id = $1`, [org]).then((r) => r[0].slug)
  const join = (org: string, user: string, role: string, at = '2026-01-01T00:00:00Z') =>
    q(`insert into organization_members(organization_id, user_id, role, created_at) values ($1,$2,$3,$4)`, [org, user, role, at])

  it('findByUserAndSlug devuelve la empresa y el rol del usuario en una sola consulta', async () => {
    const org = await newOrg()
    await join(org, U1, 'admin')
    const found = await organizationRepository.findByUserAndSlug(U1, await slugOf(org))
    expect(found).toMatchObject({ id: org, role: 'admin' })
    expect(found).not.toHaveProperty('createdAt')
    expect(found).not.toHaveProperty('ownerUserId')
  })

  it('findByUserAndSlug: quien no es miembro, o un slug inexistente, no ve nada', async () => {
    const org = await newOrg()
    await join(org, U1, 'owner')
    expect(await organizationRepository.findByUserAndSlug(U2, await slugOf(org))).toBeUndefined()
    expect(await organizationRepository.findByUserAndSlug(U1, 'no-existe')).toBeUndefined()
  })

  it('findByUserAndSlug: con varias empresas devuelve la del slug pedido, con el rol de ESA empresa', async () => {
    const a = await newOrg()
    const b = await newOrg()
    await join(a, U2, 'owner')
    await join(b, U2, 'viewer')
    expect(await organizationRepository.findByUserAndSlug(U2, await slugOf(a))).toMatchObject({ id: a, role: 'owner' })
    expect(await organizationRepository.findByUserAndSlug(U2, await slugOf(b))).toMatchObject({ id: b, role: 'viewer' })
  })

  it('findAllByUserId lista solo las del usuario, de la más antigua a la más nueva', async () => {
    const u = '33333333-3333-3333-3333-333333333333'
    const [first, second] = [await newOrg(), await newOrg()]
    await join(second, u, 'member', '2026-03-01T00:00:00Z')
    await join(first, u, 'owner', '2026-02-01T00:00:00Z')
    expect((await organizationRepository.findAllByUserId(u)).map((o) => o.id)).toEqual([first, second])
  })

  it('la migración 009 crea los índices esperados', async () => {
    const rows = await q<{ indexname: string }>(`select indexname from pg_indexes where indexname in ('organization_members_user_idx','organization_modules_org_module_idx','invoices_org_due_idx')`)
    expect(rows.map((r) => r.indexname).sort()).toEqual(['invoices_org_due_idx', 'organization_members_user_idx', 'organization_modules_org_module_idx'])
  })
})
