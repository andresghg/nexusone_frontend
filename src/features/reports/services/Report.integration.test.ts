// Reportes contra Postgres real (PGlite): repositorio + servicio, con documentos emitidos por los servicios reales.
// Se salta solo si @electric-sql/pglite no está instalado.
import { readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { beforeAll, describe, expect, it, vi } from 'vitest'

type Pg = {
  query: <T>(text: string, params?: unknown[]) => Promise<{ rows: T[] }>
  exec: (text: string) => Promise<unknown>
}

const holder = vi.hoisted(() => ({ db: null as unknown, pg: null as unknown }))
vi.mock('@/db', () => ({
  get db() {
    return holder.db
  },
}))

const pgliteName = '@electric-sql/pglite'
const pgliteModule = (await import(/* @vite-ignore */ pgliteName).catch(() => null)) as { PGlite: new () => Pg } | null
const hasPglite = pgliteModule !== null

import { billingSettingsRepository } from '@/features/billing/services/BillingSettingsRepository'
import { invoiceRepository } from '@/features/billing/services/InvoiceRepository'
import { InvoiceService } from '@/features/billing/services/InvoiceService'
import { DEFAULT_BILLING_SETTINGS, type BillingSettings } from '@/features/billing/types/billing'
import { customerRepository } from '@/features/customers/services/CustomerRepository'
import ExcelJS from 'exceljs'
import { loadReport } from './loadReport'
import { buildReportWorkbook } from './reportXlsx'
import { reportRepository } from './ReportRepository'
import { parseReportParams } from '../utils/reportParams'
import { ReportService } from './ReportService'

const sqlFile = hasPglite
  ? readdirSync(resolve(process.cwd(), 'db/sql')).filter((n) => n.endsWith('.sql')).sort().map((name) => readFileSync(resolve(process.cwd(), 'db/sql', name), 'utf8')).join('\n')
  : ''
const pg = () => holder.pg as Pg
const q = async <T = Record<string, unknown>>(text: string, params: unknown[] = []) => (await pg().query<T>(text, params)).rows

let userId = ''
let clock = new Date('2026-11-23T15:00:00Z') // 12:00 del 23 de noviembre en Santiago
const at = (iso: string) => {
  clock = new Date(iso)
}
const settings: BillingSettings = structuredClone(DEFAULT_BILLING_SETTINGS)
const ALL = ['pos.facturacion.read', 'pos.facturacion.create', 'pos.facturacion.void', 'finanzas.reportes.read']
const access = (permissions: string[]) => ({
  authorize: async (_u: string, org: string, permission: string) =>
    permissions.includes(permission) ? ({ organizationId: org, role: 'admin', permissions } as never) : null,
})
const invoices = new InvoiceService(invoiceRepository, { find: async () => settings, save: async () => {} }, customerRepository, access(ALL), () => clock)
const reports = (permissions = ALL) => new ReportService(reportRepository, billingSettingsRepository, access(permissions), () => clock)

const newOrg = async (timezone?: string) => {
  const id = (await q<{ id: string }>(
    `insert into organizations(name, slug, legal_name, tax_id, address) values ('Org', $1, 'Acme SpA', '76.000.000-1', 'Calle 1') returning id`,
    [`s-${Math.random().toString(36).slice(2)}`],
  ))[0].id
  if (timezone) await q(`insert into billing_settings(organization_id, timezone) values ($1,$2)`, [id, timezone])
  return id
}
const newProduct = async (org: string, name: string, price: number, stock = 1000) => {
  const id = (await q<{ id: string }>(
    `insert into products(organization_id, sku, name, unit, price, track_stock) values ($1,$2,$3,'un',$4,true) returning id`,
    [org, `SKU-${name.toUpperCase().slice(0, 4)}`, name, price],
  ))[0].id
  await q(`insert into stock_movements(organization_id, product_id, type, delta) values ($1,$2,'in',$3)`, [org, id, stock])
  return id
}
const newCustomer = async (org: string, name: string) =>
  (await q<{ id: string }>(`insert into customers(organization_id, name) values ($1,$2) returning id`, [org, name]))[0].id

const productLine = (productId: string, quantity = 1) => ({
  productId, description: '', unit: '', quantity, unitPrice: 0, discountType: 'percent' as const, discountValue: 0, taxRate: null,
})
const freeLine = (description: string, unitPrice: number, quantity = 1) => ({
  productId: null, description, unit: 'un', quantity, unitPrice, discountType: 'percent' as const, discountValue: 0, taxRate: null,
})
const issue = async (
  org: string,
  lines: ReturnType<typeof productLine>[],
  over: { paid?: boolean; customerId?: string | null } = {},
) => {
  const result = await invoices.issue(userId, org, {
    documentType: 'invoice', customerId: over.customerId ?? null, dueDate: null, notes: '', paid: over.paid ?? false,
    idempotencyKey: crypto.randomUUID(), lines,
  })
  expect(result.error).toBe('')
  return result.invoice!.id
}
const itemOf = async (invoiceId: string, position = 1) =>
  (await q<{ id: string }>(`select id from invoice_items where invoice_id=$1 and position=$2`, [invoiceId, position]))[0].id
const credit = async (org: string, invoiceId: string, lines: { itemId: string; quantity: number }[]) => {
  const result = await invoices.issueCreditNote(userId, org, {
    invoiceId, reason: 'Devolución', idempotencyKey: crypto.randomUUID(), lines: lines.map((l) => ({ ...l, restock: false })),
  })
  expect(result.error).toBe('')
}
const setDue = (invoiceId: string, due: string) => q(`update invoices set due_date=$2 where id=$1`, [invoiceId, due])

const sales = async (org: string, from: string, to: string, permissions?: string[]) => {
  const result = await reports(permissions).sales(userId, org, { from, to })
  if (!('report' in result)) throw new Error(result.error)
  return result.report
}
const day = (report: Awaited<ReturnType<typeof sales>>, bucket: string) => report.points.find((p) => p.bucket === bucket)!

describe.skipIf(!hasPglite)('Reportes contra Postgres real', () => {
  beforeAll(async () => {
    const { PGlite } = pgliteModule!
    const { drizzle } = await import('drizzle-orm/pglite')
    const client = new PGlite()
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
    userId = (await client.query<{ id: string }>(`insert into auth.users default values returning id`)).rows[0].id
    holder.pg = client
    holder.db = drizzle({ client: client as never })
  })

  describe('ventas', () => {
    it('agrupa por día de la empresa: un documento de las 23:30 locales cae en su día, no en el de UTC', async () => {
      const org = await newOrg()
      const cola = await newProduct(org, 'Cola', 1190)
      at('2026-11-22T14:00:00Z') // 11:00 del 22
      await issue(org, [productLine(cola, 2)]) // 2.380
      at('2026-11-23T02:30:00Z') // 23:30 del 22 (UTC ya es 23)
      await issue(org, [productLine(cola)]) // 1.190
      at('2026-11-23T03:30:00Z') // 00:30 del 23
      await issue(org, [productLine(cola)]) // 1.190

      const report = await sales(org, '2026-11-21', '2026-11-23')
      expect(report.granularity).toBe('day')
      expect(report.points.map((p) => [p.bucket, p.documents, p.invoicedTotal, p.invoicedSubtotal])).toEqual([
        ['2026-11-21', 0, 0, 0],
        ['2026-11-22', 2, 3570, 3000],
        ['2026-11-23', 1, 1190, 1000],
      ])
      expect(report.totals).toMatchObject({ documents: 3, invoicedTotal: 4760, netTotal: 4760, netSubtotal: 4000, netTax: 760, averageTicket: 1587 })
    })

    it('el rango incluye el primer y el último día completos', async () => {
      const org = await newOrg()
      const cola = await newProduct(org, 'Cola', 1190)
      at('2026-11-10T03:00:00Z') // 00:00 del 10 (primer instante)
      await issue(org, [productLine(cola)])
      at('2026-11-11T02:59:59Z') // 23:59:59 del 10 (último instante)
      await issue(org, [productLine(cola)])
      at('2026-11-11T03:00:00Z') // ya es el 11
      await issue(org, [productLine(cola)])
      const report = await sales(org, '2026-11-10', '2026-11-10')
      expect(report.points).toHaveLength(1)
      expect(report.points[0]).toMatchObject({ bucket: '2026-11-10', documents: 2 })
    })

    it('las anuladas y los borradores no cuentan', async () => {
      const org = await newOrg()
      const cola = await newProduct(org, 'Cola', 1190)
      at('2026-11-20T15:00:00Z')
      await issue(org, [productLine(cola)])
      const anulada = await issue(org, [productLine(cola, 5)])
      expect((await invoices.voidInvoice(userId, org, { invoiceId: anulada, reason: 'Error de digitación' })).error).toBe('')
      await q(
        `insert into invoices(organization_id, currency, currency_decimals, tax_name, prices_include_tax, subtotal, tax_total, total)
         values ($1,'CLP',0,'IVA',true,1000,190,1190)`,
        [org],
      )
      const report = await sales(org, '2026-11-20', '2026-11-20')
      expect(report.totals).toMatchObject({ documents: 1, invoicedTotal: 1190 })
    })

    it('una nota de crédito resta el día en que se emite, no el de la venta que corrige', async () => {
      const org = await newOrg()
      const cola = await newProduct(org, 'Cola', 1190)
      at('2026-11-20T15:00:00Z')
      const inv = await issue(org, [productLine(cola, 2)]) // 2.380
      at('2026-11-22T15:00:00Z')
      await credit(org, inv, [{ itemId: await itemOf(inv), quantity: 1 }]) // −1.190

      const report = await sales(org, '2026-11-20', '2026-11-22')
      expect(report.points.map((p) => [p.bucket, p.netTotal, p.creditNotes])).toEqual([
        ['2026-11-20', 2380, 0],
        ['2026-11-21', 0, 0],
        ['2026-11-22', -1190, 1], // ese día solo hubo la devolución
      ])
      expect(report.totals).toMatchObject({ documents: 1, creditNotes: 1, invoicedTotal: 2380, creditedTotal: 1190, netTotal: 1190, netSubtotal: 1000, netTax: 190, averageTicket: 2380 })
      // mirando solo el día de la venta, la devolución todavía no existe
      expect((await sales(org, '2026-11-20', '2026-11-20')).totals).toMatchObject({ netTotal: 2380, creditNotes: 0 })
    })

    it('en rangos largos agrupa por mes, y respeta el cambio de mes en la zona de la empresa', async () => {
      const org = await newOrg()
      const cola = await newProduct(org, 'Cola', 1190)
      at('2026-09-15T15:00:00Z')
      await issue(org, [productLine(cola)])
      at('2026-11-01T02:30:00Z') // 23:30 del 31 de octubre en Santiago
      await issue(org, [productLine(cola)])
      at('2026-11-01T03:30:00Z') // 00:30 del 1 de noviembre
      await issue(org, [productLine(cola)])

      const report = await sales(org, '2026-09-01', '2026-11-30')
      expect(report.granularity).toBe('month')
      expect(report.points.map((p) => [p.bucket, p.documents])).toEqual([['2026-09', 1], ['2026-10', 1], ['2026-11', 1]])
    })

    it('usa la zona horaria configurada por la empresa', async () => {
      const santiago = await newOrg()
      const nuevaYork = await newOrg('America/New_York')
      for (const org of [santiago, nuevaYork]) {
        const cola = await newProduct(org, 'Cola', 1190)
        at('2026-11-23T03:30:00Z') // 00:30 del 23 en Santiago (UTC-3), 22:30 del 22 en Nueva York (UTC-5)
        await issue(org, [productLine(cola)])
      }
      expect((await sales(santiago, '2026-11-22', '2026-11-23')).points.map((p) => p.documents)).toEqual([0, 1])
      expect((await sales(nuevaYork, '2026-11-22', '2026-11-23')).points.map((p) => p.documents)).toEqual([1, 0])
    })

    it('cuenta lo cobrado en el período por fecha de cobro, sin los cobros anulados ni los de documentos anulados', async () => {
      const org = await newOrg()
      const cola = await newProduct(org, 'Cola', 1190)
      at('2026-11-20T15:00:00Z')
      await issue(org, [productLine(cola, 2)], { paid: true }) // cobrado al emitir: 2.380 el 20
      const b = await issue(org, [productLine(cola, 2)]) // 2.380 sin cobrar
      const anulado = await issue(org, [productLine(cola)], { paid: true }) // 1.190 cobrado... y luego se anula
      await invoices.voidInvoice(userId, org, { invoiceId: anulado, reason: 'Error de digitación' })
      at('2026-11-22T15:00:00Z')
      await invoices.addPayment(userId, org, { invoiceId: b, amount: 1000, method: 'cash', reference: '' })
      await invoices.addPayment(userId, org, { invoiceId: b, amount: 500, method: 'cash', reference: '' })
      const [payment] = await q<{ id: string }>(`select id from invoice_payments where invoice_id=$1 and amount=500`, [b])
      await invoices.voidPayment(userId, org, { paymentId: payment.id, reason: 'Error de monto' })

      expect((await sales(org, '2026-11-20', '2026-11-22')).totals.collected).toBe(3380)
      expect((await sales(org, '2026-11-21', '2026-11-22')).totals.collected).toBe(1000)
      expect((await sales(org, '2026-11-20', '2026-11-20')).totals.collected).toBe(2380)
    })

    it('no mezcla empresas', async () => {
      const a = await newOrg()
      const b = await newOrg()
      const colaA = await newProduct(a, 'Cola', 1190)
      const colaB = await newProduct(b, 'Cola', 1190)
      at('2026-11-20T15:00:00Z')
      await issue(a, [productLine(colaA)])
      await issue(b, [productLine(colaB, 3)])
      expect((await sales(a, '2026-11-20', '2026-11-20')).totals).toMatchObject({ documents: 1, invoicedTotal: 1190 })
      expect((await sales(b, '2026-11-20', '2026-11-20')).totals).toMatchObject({ documents: 1, invoicedTotal: 3570 })
    })

    it('sin permiso de reportes no entrega nada', async () => {
      const org = await newOrg()
      const result = await reports(['pos.facturacion.read']).sales(userId, org, { from: '2026-11-01', to: '2026-11-02' })
      expect(result).toEqual({ error: 'No tienes permisos para ver los reportes' })
    })
  })

  describe('productos más vendidos', () => {
    const top = async (org: string, from: string, to: string, extra: { rank?: 'revenue' | 'quantity'; limit?: number } = {}) => {
      const result = await reports().topProducts(userId, org, { from, to, ...extra })
      if (!('report' in result)) throw new Error(result.error)
      return result.report.products
    }

    async function scenario() {
      const org = await newOrg()
      const cola = await newProduct(org, 'Cola', 1190)
      const agua = await newProduct(org, 'Agua', 400)
      at('2026-11-20T15:00:00Z')
      const doc1 = await invoices.issue(userId, org, {
        documentType: 'invoice', customerId: null, dueDate: null, notes: '', paid: false, idempotencyKey: crypto.randomUUID(),
        lines: [productLine(cola, 5), productLine(agua, 10), freeLine('Flete', 2000)],
      })
      const inv1 = doc1.invoice!.id
      at('2026-11-21T15:00:00Z')
      await issue(org, [productLine(cola, 1)])
      at('2026-11-22T15:00:00Z')
      await credit(org, inv1, [{ itemId: await itemOf(inv1, 1), quantity: 2 }, { itemId: await itemOf(inv1, 3), quantity: 1 }]) // 2 colas y el flete completo
      return { org, cola, agua, inv1 }
    }

    it('descuenta lo acreditado, ordena por importe y deja fuera lo totalmente acreditado', async () => {
      const { org, cola, agua } = await scenario()
      const products = await top(org, '2026-11-20', '2026-11-23')
      expect(products.map((p) => [p.description, p.quantity, p.total, p.net])).toEqual([
        ['Cola', 4, 4760, 4000], // 5 + 1 − 2 unidades
        ['Agua', 10, 4000, 3361],
      ])
      expect(products[0]).toMatchObject({ productId: cola, sku: 'SKU-COLA', unit: 'un' })
      expect(products[1].productId).toBe(agua)
      // el flete se vendió y se acreditó entero: no aparece
      expect(products.some((p) => p.description === 'Flete')).toBe(false)
    })

    it('se puede ordenar por cantidad', async () => {
      const { org } = await scenario()
      expect((await top(org, '2026-11-20', '2026-11-23', { rank: 'quantity' })).map((p) => p.description)).toEqual(['Agua', 'Cola'])
    })

    it('el límite recorta la lista', async () => {
      const { org } = await scenario()
      expect((await top(org, '2026-11-20', '2026-11-23', { limit: 1 })).map((p) => p.description)).toEqual(['Cola'])
    })

    it('una devolución posterior al rango no resta dentro del rango', async () => {
      const { org, inv1 } = await scenario()
      at('2026-11-25T15:00:00Z')
      await credit(org, inv1, [{ itemId: await itemOf(inv1, 1), quantity: 1 }])
      const cola = async (to: string) => (await top(org, '2026-11-20', to)).find((p) => p.description === 'Cola')
      expect(await cola('2026-11-23')).toMatchObject({ quantity: 4, total: 4760 })
      expect(await cola('2026-11-25')).toMatchObject({ quantity: 3, total: 3570 }) // con la devolución del 25
    })

    it('mirando solo el día de la venta la devolución aún no existe', async () => {
      const { org } = await scenario()
      const products = await top(org, '2026-11-20', '2026-11-20')
      expect(products.map((p) => [p.description, p.quantity])).toEqual([['Cola', 5], ['Agua', 10], ['Flete', 1]]) // por importe: 5.950, 4.000, 2.000
    })

    it('los conceptos libres se agrupan por descripción; los documentos anulados no cuentan', async () => {
      const org = await newOrg()
      at('2026-11-20T15:00:00Z')
      await issue(org, [freeLine('Flete', 2000)] as never)
      await issue(org, [freeLine('Flete', 2000, 2)] as never)
      await issue(org, [freeLine('Instalación', 5000)] as never)
      const anulada = await issue(org, [freeLine('Flete', 2000, 10)] as never)
      await invoices.voidInvoice(userId, org, { invoiceId: anulada, reason: 'Error de digitación' })

      const products = await top(org, '2026-11-20', '2026-11-20')
      expect(products.map((p) => [p.description, p.productId, p.quantity, p.total])).toEqual([
        ['Flete', null, 3, 6000],
        ['Instalación', null, 1, 5000],
      ])
    })

    it('con el mismo importe ordena por nombre, siempre igual', async () => {
      const org = await newOrg()
      const zeta = await newProduct(org, 'Zeta', 1190)
      const medio = await newProduct(org, 'Medio', 1190)
      const alfa = await newProduct(org, 'Alfa', 1190)
      at('2026-11-20T15:00:00Z')
      await issue(org, [productLine(zeta, 2), productLine(medio, 2), productLine(alfa, 2)])
      for (const rank of ['revenue', 'quantity'] as const) {
        expect((await top(org, '2026-11-20', '2026-11-20', { rank })).map((p) => p.description)).toEqual(['Alfa', 'Medio', 'Zeta'])
      }
    })

    describe('contexto del ranking', () => {
      const full = async (org: string, from: string, to: string, extra: { rank?: 'revenue' | 'quantity'; limit?: number } = {}) => {
        const result = await reports().topProducts(userId, org, { from, to, ...extra })
        if (!('report' in result)) throw new Error(result.error)
        return result.report
      }

      it('la participación y el resumen cuentan TODO lo vendido, aunque la lista esté recortada', async () => {
        const { org } = await scenario()
        const report = await full(org, '2026-11-20', '2026-11-23', { limit: 1 })
        // Cola 4.760 + Agua 4.000 = 8.760 (el flete quedó totalmente acreditado y no cuenta)
        expect(report.summary).toMatchObject({ products: 2, total: 8760 })
        expect(report.products).toHaveLength(1)
        expect(report.products[0]).toMatchObject({ description: 'Cola', share: 54.3, averagePrice: 1190 })
      })

      it('compara con el período anterior de igual duración, producto por producto', async () => {
        const { org } = await scenario()
        at('2026-11-18T15:00:00Z') // dentro del período anterior (16 al 19 de noviembre)
        await issue(org, [productLine((await q<{ id: string }>(`select id from products where organization_id=$1 and name='Cola'`, [org]))[0].id, 1)])
        const report = await full(org, '2026-11-20', '2026-11-23')

        expect(report.previousRange).toEqual({ from: '2026-11-16', to: '2026-11-19' })
        const byName = Object.fromEntries(report.products.map((p) => [p.description, p]))
        expect(byName.Cola).toMatchObject({ previousQuantity: 1, previousTotal: 1190 })
        expect(byName.Agua).toMatchObject({ previousQuantity: 0, previousTotal: 0 })
        expect(report.summary.previousTotal).toBe(1190)
      })

      it('lo vendido antes y devuelto después también se compara neto, y un concepto libre se cruza por su descripción', async () => {
        const org = await newOrg()
        at('2026-11-12T15:00:00Z')
        const antes = await issue(org, [freeLine('Flete', 1000, 3)] as never)
        at('2026-11-14T15:00:00Z')
        await credit(org, antes, [{ itemId: await itemOf(antes), quantity: 1 }]) // queda 2 vendidos netos
        at('2026-11-20T15:00:00Z')
        await issue(org, [freeLine('Flete', 1000, 4)] as never)

        const report = await full(org, '2026-11-20', '2026-11-23')
        expect(report.previousRange).toEqual({ from: '2026-11-16', to: '2026-11-19' })
        expect(report.products[0]).toMatchObject({ description: 'Flete', quantity: 4, previousQuantity: 0 }) // la venta y la nota son del 12 y 14: fuera del período anterior
        const wider = await full(org, '2026-11-14', '2026-11-20')
        expect(wider.products[0]).toMatchObject({ description: 'Flete', quantity: 4 - 1, previousQuantity: 3 })
      })

      it('sin ventas en ninguno de los dos períodos todo queda en cero', async () => {
        const org = await newOrg()
        const report = await full(org, '2026-11-20', '2026-11-23')
        expect(report.products).toEqual([])
        expect(report.summary).toEqual({ products: 0, total: 0, previousTotal: 0 })
      })
    })

    describe('con stock y sin ventas', () => {
      const unsoldOf = async (org: string, from: string, to: string) => {
        const result = await reports().topProducts(userId, org, { from, to })
        if (!('report' in result)) throw new Error(result.error)
        return result.report.unsold
      }
      const setCost = (id: string, cost: number) => q(`update products set cost=$2 where id=$1`, [id, cost])

      async function stocked() {
        const org = await newOrg()
        const cola = await newProduct(org, 'Cola', 1190) // se vende en el período
        const agua = await newProduct(org, 'Agua', 400) // 1.000 en stock × 100 = 100.000
        const pan = await newProduct(org, 'Pan', 900, 10) // 10 × 3.000 = 30.000
        const te = await newProduct(org, 'Te', 700, 20) // se vendió antes del período: 20 × 500 = 10.000
        const viejo = await newProduct(org, 'Viejo', 100, 50) // inactivo
        const servicio = await newProduct(org, 'Servicio', 100, 50) // sin control de stock
        const vacio = await newProduct(org, 'Vacio', 100) // sin existencias
        await setCost(agua, 100)
        await setCost(pan, 3000)
        await setCost(te, 500)
        await setCost(viejo, 5000)
        await setCost(servicio, 5000)
        await setCost(vacio, 5000)
        await q(`update products set active=false where id=$1`, [viejo])
        await q(`update products set track_stock=false where id=$1`, [servicio])
        await q(`insert into stock_movements(organization_id, product_id, type, delta) values ($1,$2,'out',-1000)`, [org, vacio])
        at('2026-11-18T15:00:00Z')
        await issue(org, [productLine(te, 1)])
        at('2026-11-21T15:00:00Z')
        await issue(org, [productLine(cola, 1)])
        return { org, cola, agua, pan, te }
      }

      it('trae los activos con control de stock y existencias que no se vendieron, de mayor a menor valor en bodega', async () => {
        const { org } = await stocked()
        const unsold = await unsoldOf(org, '2026-11-20', '2026-11-23')
        expect(unsold.map((p) => [p.name, p.stock, p.stockValue])).toEqual([
          ['Agua', 1000, 100000],
          ['Pan', 10, 30000],
          ['Te', 19, 9500], // se vendió 1 el 18 (fuera del período): quedan 19 × 500
        ])
        expect(unsold[0]).toMatchObject({ sku: 'SKU-AGUA', unit: 'un' })
      })

      it('lo que sí se vendió en el período no aparece, y al ampliar el período deja de aparecer también lo vendido antes', async () => {
        const { org } = await stocked()
        expect((await unsoldOf(org, '2026-11-20', '2026-11-23')).some((p) => p.name === 'Cola')).toBe(false)
        expect((await unsoldOf(org, '2026-11-17', '2026-11-23')).map((p) => p.name)).toEqual(['Agua', 'Pan'])
      })

      it('una nota de crédito no cuenta como venta: un producto que solo tiene devoluciones sigue sin ventas', async () => {
        const org = await newOrg()
        const cola = await newProduct(org, 'Cola', 1190)
        await q(`update products set cost=100 where id=$1`, [cola])
        at('2026-11-10T15:00:00Z')
        const antes = await issue(org, [productLine(cola, 2)])
        at('2026-11-21T15:00:00Z')
        await credit(org, antes, [{ itemId: await itemOf(antes), quantity: 1 }]) // devolución dentro del período, venta fuera
        expect((await unsoldOf(org, '2026-11-20', '2026-11-23')).map((p) => p.name)).toEqual(['Cola'])
      })

      it('respeta la zona horaria de la empresa: una venta de las 23:30 locales cuenta en su día', async () => {
        const org = await newOrg()
        const cola = await newProduct(org, 'Cola', 1190)
        at('2026-11-21T02:30:00Z') // 23:30 del 20 de noviembre en Santiago
        await issue(org, [productLine(cola, 1)])
        expect(await unsoldOf(org, '2026-11-20', '2026-11-20')).toEqual([])
        expect((await unsoldOf(org, '2026-11-21', '2026-11-21')).map((p) => p.name)).toEqual(['Cola'])
      })

      it('no mezcla empresas', async () => {
        const a = await newOrg()
        const b = await newOrg()
        await newProduct(a, 'Solo A', 100)
        expect((await unsoldOf(b, '2026-11-20', '2026-11-23')).map((p) => p.name)).toEqual([])
      })
    })

    it('no mezcla empresas', async () => {
      const a = await newOrg()
      const b = await newOrg()
      const colaA = await newProduct(a, 'Cola', 1190)
      const colaB = await newProduct(b, 'Cola', 1190)
      at('2026-11-20T15:00:00Z')
      await issue(a, [productLine(colaA, 1)])
      await issue(b, [productLine(colaB, 7)])
      expect((await top(a, '2026-11-20', '2026-11-20'))[0].quantity).toBe(1)
      expect((await top(b, '2026-11-20', '2026-11-20'))[0].quantity).toBe(7)
    })
  })

  describe('agenda', () => {
    const WITH_AGENDA = [...ALL, 'gestion.agenda.read']
    const range = { from: '2026-11-20', to: '2026-11-23' }
    const newResource = async (org: string, name: string, active = true) =>
      (await q<{ id: string }>(`insert into agenda_resources(organization_id, name, active) values ($1,$2,$3) returning id`, [org, name, active]))[0].id
    const appt = (org: string, startsAt: string, minutes: number, status = 'completed', resourceId: string | null = null) =>
      q(
        `insert into appointments(organization_id, title, starts_at, ends_at, status, resource_id)
         values ($1, 'Cita', $2::timestamptz, $2::timestamptz + ($3 || ' minutes')::interval, $4, $5)`,
        [org, startsAt, String(minutes), status, resourceId],
      )
    const agendaOf = async (org: string, input = range, permissions = WITH_AGENDA) => {
      const result = await reports(permissions).agenda(userId, org, input)
      if (!('report' in result)) throw new Error(result.error)
      return result.report
    }

    // Santiago está en UTC−3 en noviembre: 12:00Z = 09:00 locales
    async function week() {
      const org = await newOrg()
      const ana = await newResource(org, 'Ana')
      const beto = await newResource(org, 'Beto')
      await appt(org, '2026-11-20T12:00:00Z', 60, 'completed', ana) // vie 20, 09:00
      await appt(org, '2026-11-20T13:00:00Z', 30, 'completed', ana) // vie 20, 10:00
      await appt(org, '2026-11-20T18:00:00Z', 30, 'no_show', beto) // vie 20, 15:00
      await appt(org, '2026-11-21T02:30:00Z', 30, 'completed') // 23:30 del vie 20 (ya es sábado en UTC)
      await appt(org, '2026-11-21T14:00:00Z', 30, 'canceled', ana) // sáb 21, 11:00
      await appt(org, '2026-11-22T13:00:00Z', 60, 'scheduled') // dom 22, 10:00
      await appt(org, '2026-11-19T15:00:00Z', 30) // fuera: antes del rango
      await appt(org, '2026-11-24T15:00:00Z', 30, 'scheduled') // fuera: después del rango
      await appt(await newOrg(), '2026-11-20T12:00:00Z', 30) // otra empresa
      return { org, ana, beto }
    }

    it('cuenta las citas por estado, con la asistencia y el tiempo agendado', async () => {
      const { org } = await week()
      const { totals } = await agendaOf(org)
      expect(totals).toMatchObject({ total: 6, completed: 3, noShow: 1, canceled: 1, scheduled: 1 })
      expect(totals.attendanceRate).toBe(75) // 3 atendidas de 4 cerradas
      expect(totals.cancellationRate).toBe(16.7) // 1 de 6
      expect(totals.bookedMinutes).toBe(60 + 30 + 30 + 30 + 60) // sin la cancelada
      expect(totals.completedMinutes).toBe(60 + 30 + 30)
    })

    it('cuenta cada cita en el día LOCAL en que empieza: la de las 23:30 va al viernes, no al sábado', async () => {
      const { org } = await week()
      const { points } = await agendaOf(org)
      expect(points.map((p) => [p.bucket, p.total])).toEqual([['2026-11-20', 4], ['2026-11-21', 1], ['2026-11-22', 1], ['2026-11-23', 0]])
      expect(points[0]).toMatchObject({ completed: 3, noShow: 1 })
    })

    it('respeta la zona horaria de la empresa', async () => {
      const org = await newOrg('Asia/Tokyo')
      await appt(org, '2026-11-20T20:00:00Z', 30) // 05:00 del sábado 21 en Tokio
      expect((await agendaOf(org, { from: '2026-11-20', to: '2026-11-20' })).totals.total).toBe(0)
      expect((await agendaOf(org, { from: '2026-11-21', to: '2026-11-21' })).totals.total).toBe(1)
    })

    it('agrupa por profesional: los que no tienen y los desactivados también aparecen, más citas primero', async () => {
      const { org } = await week()
      const carla = await newResource(org, 'Carla', false) // desactivada: sigue en el historial
      await appt(org, '2026-11-23T12:00:00Z', 30, 'completed', carla)
      const { resources } = await agendaOf(org)
      expect(resources.map((r) => [r.name, r.total])).toEqual([['Ana', 3], ['Sin profesional', 2], ['Beto', 1], ['Carla', 1]])
      expect(resources[0]).toMatchObject({ completed: 2, canceled: 1, bookedMinutes: 90, attendanceRate: 100 })
      expect(resources[1]).toMatchObject({ resourceId: null, completed: 1, scheduled: 1, attendanceRate: 100 })
      expect(resources[2]).toMatchObject({ noShow: 1, attendanceRate: 0 })
    })

    it('los días de la semana y las horas no cuentan las canceladas y usan la hora local', async () => {
      const { org } = await week()
      const { weekdays, hours } = await agendaOf(org)
      expect(weekdays.map((d) => d.appointments)).toEqual([0, 0, 0, 0, 4, 0, 1]) // vie 4 (la de las 23:30 incluida), dom 1; sáb solo tenía una cancelada
      expect(hours).toEqual([{ hour: 9, appointments: 1 }, { hour: 10, appointments: 2 }, { hour: 15, appointments: 1 }, { hour: 23, appointments: 1 }])
    })

    it('en rangos largos agrupa por mes', async () => {
      const org = await newOrg()
      await appt(org, '2026-09-10T15:00:00Z', 30)
      await appt(org, '2026-11-10T15:00:00Z', 30)
      const report = await agendaOf(org, { from: '2026-01-01', to: '2026-11-23' })
      expect(report.granularity).toBe('month')
      expect(report.points.find((p) => p.bucket === '2026-09')?.total).toBe(1)
      expect(report.points.find((p) => p.bucket === '2026-11')?.total).toBe(1)
      expect(report.points).toHaveLength(11)
    })

    it('sin citas todo queda en cero y sin porcentaje de asistencia', async () => {
      const report = await agendaOf(await newOrg())
      expect(report.totals).toMatchObject({ total: 0, attendanceRate: null, cancellationRate: 0, bookedMinutes: 0 })
      expect(report.resources).toEqual([])
      expect(report.hours).toEqual([])
      expect(report.weekdays).toHaveLength(7)
    })

    it('no mezcla empresas', async () => {
      const { org } = await week()
      const other = await newOrg()
      expect((await agendaOf(other)).totals.total).toBe(0)
      expect((await agendaOf(org)).totals.total).toBe(6)
    })

    it('exige poder ver los reportes y también la agenda', async () => {
      const { org } = await week()
      expect(await reports(ALL).agenda(userId, org, range)).toEqual({ error: 'No tienes permisos para ver la agenda' })
      expect(await reports(['gestion.agenda.read']).agenda(userId, org, range)).toEqual({ error: 'No tienes permisos para ver los reportes' })
    })
  })

  describe('cuentas por cobrar', () => {
    async function ledger() {
      const org = await newOrg()
      const cola = await newProduct(org, 'Cola', 1190)
      const ana = await newCustomer(org, 'Ana Pérez')
      const beto = await newCustomer(org, 'Beto Soto')
      at('2026-09-01T15:00:00Z')

      const a = await issue(org, [productLine(cola)], { customerId: ana }) // 1.190, vence 30/11 (al día)
      const b = await issue(org, [productLine(cola, 2)], { customerId: beto }) // 2.380, 1.000 cobrados, vencido hace 10 días
      const c = await issue(org, [productLine(cola)], { customerId: ana }) // 1.190, vencido hace 53 días
      const d = await issue(org, [productLine(cola)]) // 1.190, vencido hace 100 días, sin cliente
      const e = await issue(org, [productLine(cola, 2)]) // 2.380 − nota de 1.190 = 1.190, vencido hace 64 días
      const pagada = await issue(org, [productLine(cola)], { paid: true })
      const acreditada = await issue(org, [productLine(cola)])
      const anulada = await issue(org, [productLine(cola)])
      const sobrepagada = await issue(org, [productLine(cola, 2)], { paid: true })

      await setDue(a, '2026-11-30')
      await setDue(b, '2026-11-13')
      await setDue(c, '2026-10-01')
      await setDue(d, '2026-08-15')
      await setDue(e, '2026-09-20')
      await invoices.addPayment(userId, org, { invoiceId: b, amount: 1000, method: 'cash', reference: '' })
      await credit(org, e, [{ itemId: await itemOf(e), quantity: 1 }])
      await credit(org, acreditada, [{ itemId: await itemOf(acreditada), quantity: 1 }])
      await credit(org, sobrepagada, [{ itemId: await itemOf(sobrepagada), quantity: 1 }]) // pagó 2.380 y debe 1.190: no debe nada
      await invoices.voidInvoice(userId, org, { invoiceId: anulada, reason: 'Error de digitación' })
      void pagada
      at('2026-11-23T15:00:00Z')
      return { org, ana, beto }
    }
    const receivables = async (org: string, permissions?: string[]) => {
      const result = await reports(permissions).receivables(userId, org)
      if (!('report' in result)) throw new Error(result.error)
      return result.report
    }

    it('suma lo que se debe descontando cobros y notas de crédito, y deja fuera lo pagado, acreditado, anulado y las notas mismas', async () => {
      const { org } = await ledger()
      const report = await receivables(org)
      expect(report).toMatchObject({ asOf: '2026-11-23', documents: 5, total: 6140, overdueDocuments: 4, overdue: 4950 })
    })

    it('reparte por tramos de atraso según la fecha de vencimiento', async () => {
      const { org } = await ledger()
      const { aging } = await receivables(org)
      expect(aging.map((row) => [row.bucket, row.documents, row.amount])).toEqual([
        ['current', 1, 1190], // vence el 30 de noviembre
        ['d1_30', 1, 1380], // 10 días de atraso: 2.380 − 1.000 cobrados
        ['d31_60', 1, 1190], // 53 días
        ['d61_90', 1, 1190], // 64 días: 2.380 − 1.190 acreditados
        ['d90_plus', 1, 1190], // 100 días
      ])
    })

    it('los tramos cambian con el día: el vencimiento de hoy aún está al día y el de ayer ya tiene 1 día de atraso', async () => {
      const org = await newOrg()
      const cola = await newProduct(org, 'Cola', 1190)
      at('2026-11-01T15:00:00Z')
      const hoy = await issue(org, [productLine(cola)])
      const ayer = await issue(org, [productLine(cola)])
      const hace30 = await issue(org, [productLine(cola)])
      const hace31 = await issue(org, [productLine(cola)])
      await setDue(hoy, '2026-11-23')
      await setDue(ayer, '2026-11-22')
      await setDue(hace30, '2026-10-24') // 30 días
      await setDue(hace31, '2026-10-23') // 31 días
      at('2026-11-23T15:00:00Z')
      const { aging } = await receivables(org)
      expect(aging.map((row) => [row.bucket, row.documents])).toEqual([['current', 1], ['d1_30', 2], ['d31_60', 1], ['d61_90', 0], ['d90_plus', 0]])
    })

    it('agrupa por cliente, de quien más debe a quien menos, y llama "Consumidor final" a quien no tiene nombre', async () => {
      const { org, ana, beto } = await ledger()
      const { debtors } = await receivables(org)
      // Ana y los documentos sin cliente deben lo mismo (2.380): primero el más antiguo
      expect(debtors.map((d) => [d.name, d.customerId, d.documents, d.amount, d.oldestDueDate])).toEqual([
        ['Consumidor final', null, 2, 2380, '2026-08-15'],
        ['Ana Pérez', ana, 2, 2380, '2026-10-01'],
        ['Beto Soto', beto, 1, 1380, '2026-11-13'],
      ])
    })

    it('ordena a los deudores por cuánto deben, no por cuán antigua es la deuda', async () => {
      const org = await newOrg()
      const cola = await newProduct(org, 'Cola', 1190)
      const grande = await newCustomer(org, 'Cliente grande')
      const chico = await newCustomer(org, 'Cliente chico')
      at('2026-11-01T15:00:00Z')
      const g1 = await issue(org, [productLine(cola, 2)], { customerId: grande }) // 2.380, vence hace 3 días
      const g2 = await issue(org, [productLine(cola, 2)], { customerId: grande }) // 2.380
      const c1 = await issue(org, [productLine(cola)], { customerId: chico }) // 1.190, vencida hace 114 días
      await setDue(g1, '2026-11-20')
      await setDue(g2, '2026-11-20')
      await setDue(c1, '2026-08-01')
      at('2026-11-23T15:00:00Z')
      const { debtors } = await receivables(org)
      expect(debtors.map((d) => [d.name, d.amount])).toEqual([['Cliente grande', 4760], ['Cliente chico', 1190]])
    })

    it('"hoy" es el de la empresa, no el de UTC', async () => {
      const org = await newOrg()
      const cola = await newProduct(org, 'Cola', 1190)
      at('2026-11-01T15:00:00Z')
      const doc = await issue(org, [productLine(cola)])
      await setDue(doc, '2026-11-22')
      at('2026-11-23T02:00:00Z') // en UTC ya es 23; en Santiago todavía es 22: vence hoy, no está atrasado
      expect((await receivables(org)).aging[0]).toMatchObject({ bucket: 'current', documents: 1 })
      at('2026-11-23T04:00:00Z') // ya es 23 en Santiago: 1 día de atraso
      expect((await receivables(org)).aging[1]).toMatchObject({ bucket: 'd1_30', documents: 1 })
    })

    it('no mezcla empresas y exige permiso de reportes', async () => {
      const { org } = await ledger()
      const vacia = await newOrg()
      expect((await receivables(vacia)).total).toBe(0)
      expect(await reports(['pos.facturacion.read']).receivables(userId, org)).toEqual({ error: 'No tienes permisos para ver los reportes' })
    })
  })

  describe('cobros por forma de pago', () => {
    type Method = 'cash' | 'transfer' | 'card' | 'other'
    const pay = async (org: string, invoiceId: string, amount: number, method: Method, when: string) => {
      at(when)
      const result = await invoices.addPayment(userId, org, { invoiceId, amount, method, reference: '' })
      expect(result.error).toBe('')
    }
    const payments = async (org: string, from: string, to: string, permissions?: string[]) => {
      const result = await reports(permissions).payments(userId, org, { from, to })
      if (!('report' in result)) throw new Error(result.error)
      return result.report
    }
    const cola = async (org: string) => newProduct(org, 'Cola', 1190)

    it('agrupa por forma de pago, con cantidad y monto, y desempata en el orden de siempre', async () => {
      const org = await newOrg()
      const p = await cola(org)
      at('2026-11-20T15:00:00Z')
      const a = await issue(org, [productLine(p)])
      const b = await issue(org, [productLine(p)])
      const c = await issue(org, [productLine(p)])
      await pay(org, a, 1190, 'cash', '2026-11-20T15:00:00Z')
      await pay(org, b, 1000, 'transfer', '2026-11-20T16:00:00Z')
      await pay(org, b, 190, 'transfer', '2026-11-21T16:00:00Z')
      await pay(org, c, 500, 'card', '2026-11-21T17:00:00Z')

      const report = await payments(org, '2026-11-01', '2026-11-23')
      expect(report.methods).toEqual([
        { method: 'cash', payments: 1, amount: 1190 }, // empata con transferencia: va primero efectivo
        { method: 'transfer', payments: 2, amount: 1190 },
        { method: 'card', payments: 1, amount: 500 },
      ])
      expect(report).toMatchObject({ payments: 4, total: 2880 })
    })

    it('un cobro anulado no cuenta, ni los cobros de un documento anulado', async () => {
      const org = await newOrg()
      const p = await cola(org)
      at('2026-11-20T15:00:00Z')
      const a = await issue(org, [productLine(p)])
      const b = await issue(org, [productLine(p)])
      const c = await issue(org, [productLine(p)])
      await pay(org, a, 1190, 'cash', '2026-11-20T15:00:00Z')
      await pay(org, b, 600, 'card', '2026-11-20T15:00:00Z')
      await pay(org, b, 300, 'card', '2026-11-20T15:30:00Z')
      await pay(org, c, 1190, 'transfer', '2026-11-20T15:00:00Z')

      const wrong = (await q<{ id: string }>(`select id from invoice_payments where invoice_id=$1 and amount=300`, [b]))[0].id
      expect((await invoices.voidPayment(userId, org, { paymentId: wrong, reason: 'Error de monto' })).error).toBe('')
      expect((await invoices.voidInvoice(userId, org, { invoiceId: c, reason: 'Duplicada' })).error).toBe('')

      const report = await payments(org, '2026-11-01', '2026-11-23')
      expect(report.methods).toEqual([
        { method: 'cash', payments: 1, amount: 1190 },
        { method: 'card', payments: 1, amount: 600 },
      ])
      expect(report.total).toBe(1790)
    })

    it('cuenta el cobro en el día de la empresa: uno de las 23:30 locales cae en su día, no en el de UTC', async () => {
      const org = await newOrg()
      const p = await cola(org)
      at('2026-11-20T15:00:00Z')
      const a = await issue(org, [productLine(p, 3)])
      await pay(org, a, 100, 'cash', '2026-11-23T02:30:00Z') // 23:30 del 22 en Santiago
      await pay(org, a, 200, 'cash', '2026-11-23T03:30:00Z') // 00:30 del 23

      expect((await payments(org, '2026-11-22', '2026-11-22')).total).toBe(100)
      expect((await payments(org, '2026-11-23', '2026-11-23')).total).toBe(200)
      expect((await payments(org, '2026-11-22', '2026-11-23')).total).toBe(300)
    })

    it('el rango incluye el primer y el último día completos', async () => {
      const org = await newOrg()
      const p = await cola(org)
      at('2026-11-05T15:00:00Z')
      const a = await issue(org, [productLine(p, 5)])
      await pay(org, a, 100, 'cash', '2026-11-10T03:00:00Z') // 00:00 del 10: primer instante
      await pay(org, a, 200, 'cash', '2026-11-11T02:59:59Z') // 23:59:59 del 10: último instante
      await pay(org, a, 400, 'cash', '2026-11-11T03:00:00Z') // ya es el 11
      const report = await payments(org, '2026-11-10', '2026-11-10')
      expect(report).toMatchObject({ payments: 2, total: 300 })
    })

    it('un cobro cuenta en la fecha en que se cobró, no en la del documento', async () => {
      const org = await newOrg()
      const p = await cola(org)
      at('2026-10-02T15:00:00Z')
      const a = await issue(org, [productLine(p)]) // emitido en octubre
      await pay(org, a, 1190, 'transfer', '2026-11-20T15:00:00Z') // cobrado en noviembre

      expect((await payments(org, '2026-10-01', '2026-10-31')).total).toBe(0)
      expect((await payments(org, '2026-11-01', '2026-11-30')).total).toBe(1190)
    })

    it('un documento emitido ya pagado deja su cobro en efectivo en el día de emisión', async () => {
      const org = await newOrg()
      const p = await cola(org)
      at('2026-11-20T15:00:00Z')
      await issue(org, [productLine(p)], { paid: true })
      const report = await payments(org, '2026-11-20', '2026-11-20')
      expect(report.methods).toEqual([{ method: 'cash', payments: 1, amount: 1190 }])
    })

    it('el total coincide con el "cobrado" del reporte de ventas del mismo período', async () => {
      const org = await newOrg()
      const p = await cola(org)
      at('2026-11-20T15:00:00Z')
      const a = await issue(org, [productLine(p, 2)])
      await pay(org, a, 1000, 'cash', '2026-11-20T15:00:00Z')
      await pay(org, a, 700, 'card', '2026-11-21T15:00:00Z')
      const cobros = await payments(org, '2026-11-01', '2026-11-23')
      const ventas = await sales(org, '2026-11-01', '2026-11-23')
      expect(cobros.total).toBe(1700)
      expect(cobros.total).toBe(ventas.totals.collected)
    })

    it('sin cobros todo queda en cero', async () => {
      const org = await newOrg()
      expect(await payments(org, '2026-11-01', '2026-11-23')).toMatchObject({ payments: 0, total: 0, methods: [] })
    })

    it('cada empresa ve solo sus cobros', async () => {
      const a = await newOrg()
      const b = await newOrg()
      const pa = await cola(a)
      const pb = await cola(b)
      at('2026-11-20T15:00:00Z')
      const ia = await issue(a, [productLine(pa)])
      const ib = await issue(b, [productLine(pb, 2)])
      await pay(a, ia, 1190, 'cash', '2026-11-20T15:00:00Z')
      await pay(b, ib, 2380, 'card', '2026-11-20T15:00:00Z')
      expect((await payments(a, '2026-11-01', '2026-11-23')).methods).toEqual([{ method: 'cash', payments: 1, amount: 1190 }])
      expect((await payments(b, '2026-11-01', '2026-11-23')).methods).toEqual([{ method: 'card', payments: 1, amount: 2380 }])
    })

    it('exige el permiso de reportes', async () => {
      const org = await newOrg()
      const result = await reports(['pos.facturacion.read']).payments(userId, org, { from: '2026-11-01', to: '2026-11-23' })
      expect(result).toEqual({ error: 'No tienes permisos para ver los reportes' })
    })

    it('usa los decimales de la moneda de la empresa', async () => {
      const org = await newOrg()
      const p = await cola(org)
      at('2026-11-20T15:00:00Z')
      const a = await issue(org, [productLine(p, 3)])
      await pay(org, a, 1, 'cash', '2026-11-20T15:00:00Z')
      await pay(org, a, 2, 'cash', '2026-11-20T15:10:00Z')
      const report = await payments(org, '2026-11-20', '2026-11-20')
      expect(report.display).toMatchObject({ currency: 'CLP', currencyDecimals: 0 })
      expect(report.total).toBe(3)
    })
  })

  describe('panel de inicio', () => {
    it('calcula hoy, ayer, la semana, el mes y lo que se debe con datos reales', async () => {
      const org = await newOrg()
      const cola = await newProduct(org, 'Cola', 1190)
      at('2026-11-01T15:00:00Z')
      await issue(org, [productLine(cola, 3)]) // 3.570 (día 1)
      at('2026-11-18T15:00:00Z')
      await issue(org, [productLine(cola)]) // 1.190 (esta semana)
      at('2026-11-22T15:00:00Z')
      const ayer = await issue(org, [productLine(cola, 2)], { paid: true }) // 2.380 (ayer)
      at('2026-11-23T15:00:00Z')
      await issue(org, [productLine(cola)]) // 1.190 (hoy)
      await credit(org, ayer, [{ itemId: await itemOf(ayer), quantity: 1 }]) // −1.190 hoy

      const summary = await reports(['pos.facturacion.read']).dashboard(userId, org)
      expect(summary).toMatchObject({
        today: { netTotal: 0, documents: 1 }, // vendió 1.190 y devolvió 1.190
        yesterday: { netTotal: 2380 },
        week: { documents: 3 }, // 18, 22 y 23
        month: { netTotal: 7140, documents: 4, averageTicket: 2083 }, // facturado 8.330 − 1.190 acreditados; ticket = 8.330 / 4 = 2.082,5 → 2.083
        receivables: { total: 3570 + 1190 + 1190, overdue: 0 },
        display: { currency: 'CLP' },
      })
    })

    it('trae los 5 más vendidos del mes por importe, netos de devoluciones, sin contar el mes anterior', async () => {
      const org = await newOrg()
      const names = ['Uno', 'Dos', 'Tres', 'Cuatro', 'Cinco', 'Seis']
      const ids: string[] = []
      for (const [index, name] of names.entries()) ids.push(await newProduct(org, name, 1000 * (index + 1)))
      at('2026-10-30T15:00:00Z')
      await issue(org, [productLine(ids[0], 50)]) // mes anterior: no cuenta
      at('2026-11-05T15:00:00Z')
      const sale = await issue(org, ids.map((id) => productLine(id, 1))) // Uno 1.000 … Seis 6.000 (precio × cantidad, sin impuesto)
      at('2026-11-23T15:00:00Z')
      await credit(org, sale, [{ itemId: await itemOf(sale, 6), quantity: 1 }]) // Seis queda en 0: no es "vendido"

      const summary = await reports(['pos.facturacion.read']).dashboard(userId, org)
      expect(summary?.bestSellers.map((p) => p.description)).toEqual(['Cinco', 'Cuatro', 'Tres', 'Dos', 'Uno'])
      expect(summary?.bestSellers[0]).toMatchObject({ quantity: 1, unit: 'un' })
    })

    it('sin ventas todo en cero', async () => {
      const org = await newOrg()
      at('2026-11-23T15:00:00Z')
      expect(await reports(['pos.facturacion.read']).dashboard(userId, org)).toMatchObject({
        today: { netTotal: 0, documents: 0 }, month: { documents: 0, averageTicket: 0 }, receivables: { total: 0, overdue: 0 },
      })
    })
  })

  describe('exportación a Excel con datos reales', () => {
    async function exported(org: string, params: Record<string, string>) {
      const loaded = await loadReport(userId, org, parseReportParams(params), { productLimit: 200 }, reports())
      if ('error' in loaded.data) throw new Error(loaded.data.error)
      const buffer = await buildReportWorkbook(loaded.data, { companyName: 'Acme SpA', generatedAt: clock })
      const book = new ExcelJS.Workbook()
      await book.xlsx.load(buffer as unknown as ExcelJS.Buffer)
      return { book, loaded }
    }
    const rowWith = (sheet: ExcelJS.Worksheet, first: unknown) => {
      let found: ExcelJS.Row | undefined
      sheet.eachRow((row) => {
        if (!found && row.getCell(1).value === first) found = row
      })
      return found!
    }

    it('las ventas descargadas cuadran con las de la pantalla, devoluciones incluidas', async () => {
      const org = await newOrg()
      const cola = await newProduct(org, 'Cola', 1190)
      at('2026-11-20T15:00:00Z')
      const inv = await issue(org, [productLine(cola, 2)])
      at('2026-11-22T15:00:00Z')
      await credit(org, inv, [{ itemId: await itemOf(inv), quantity: 1 }])
      at('2026-11-23T15:00:00Z')

      const { book, loaded } = await exported(org, { periodo: 'personalizado', desde: '2026-11-20', hasta: '2026-11-23' })
      const sheet = book.getWorksheet('Ventas')!
      expect(loaded.data.tab === 'ventas' && 'report' in loaded.data && loaded.data.report.totals.netTotal).toBe(1190)
      expect(rowWith(sheet, 'Ventas netas (con impuesto)').getCell(2).value).toBe(1190)
      expect(rowWith(sheet, 'Neto sin impuesto').getCell(2).value).toBe(1000)
      const header = rowWith(sheet, 'Día')
      const rows = [1, 2].map((n) => sheet.getRow(header.number + n))
      expect(rows.map((r) => (r.getCell(1).value as Date).toISOString().slice(0, 10))).toEqual(['2026-11-20', '2026-11-22'])
      expect(rows.map((r) => r.getCell(8).value)).toEqual([2380, -1190]) // el día de la devolución en negativo
      expect(rowWith(sheet, 'Total').getCell(8).value).toEqual({ formula: `SUM(H${header.number + 1}:H${header.number + 2})`, result: 1190 })
    })

    it('los productos descargados descuentan lo acreditado y traen más que la pantalla', async () => {
      const org = await newOrg()
      const cola = await newProduct(org, 'Cola', 1190)
      at('2026-11-20T15:00:00Z')
      const inv = await issue(org, [productLine(cola, 3)])
      at('2026-11-21T15:00:00Z')
      await credit(org, inv, [{ itemId: await itemOf(inv), quantity: 1 }])
      at('2026-11-23T15:00:00Z')
      const { book } = await exported(org, { tab: 'productos', periodo: 'personalizado', desde: '2026-11-20', hasta: '2026-11-23' })
      const sheet = book.getWorksheet('Productos')!
      // 2 vendidas netas = 100 % de lo vendido, precio medio 1.190, nada vendido antes → "Nuevo"
      expect(sheet.getRow(rowWith(sheet, 'N°').number + 1).values).toEqual([undefined, 1, 'Cola', 'SKU-COLA', 'un', 2, 2380, 2000, 1, 1190, 0, 'Nuevo'])
    })

    it('por cobrar descargado cuadra con las deudas reales', async () => {
      const org = await newOrg()
      const cola = await newProduct(org, 'Cola', 1190)
      const ana = await newCustomer(org, 'Ana Pérez')
      at('2026-11-01T15:00:00Z')
      const doc = await issue(org, [productLine(cola, 2)], { customerId: ana })
      await setDue(doc, '2026-11-13')
      at('2026-11-23T15:00:00Z')
      const { book } = await exported(org, { tab: 'cobrar' })
      const sheet = book.getWorksheet('Por cobrar')!
      expect(rowWith(sheet, 'Por cobrar').getCell(2).value).toBe(2380)
      expect(rowWith(sheet, 'Vencido').getCell(2).value).toBe(2380)
      expect(rowWith(sheet, '1 a 30 días de atraso').values).toEqual([undefined, '1 a 30 días de atraso', 1, 2380])
      expect(rowWith(sheet, 'Ana Pérez').getCell(3).value).toBe(2380)
    })

    it('sin permiso de reportes no se genera nada', async () => {
      const org = await newOrg()
      const loaded = await loadReport(userId, org, parseReportParams({}), { productLimit: 200 }, reports(['pos.facturacion.read']))
      expect(loaded.status).toBe('forbidden')
    })
  })
})
