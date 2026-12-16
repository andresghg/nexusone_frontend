import 'server-only'
import { and, asc, desc, eq, isNull, ne, sql } from 'drizzle-orm'
import { db } from '@/db'
import { agendaResources, appointments, invoiceItems, invoicePayments, invoices, products } from '@/db/schema'
import {
  AGING_BUCKETS,
  type AgingBucket,
  type AgingRow,
  type DateRange,
  type Debtor,
  type Granularity,
  type ProductRank,
  type SalesBucketRow,
  type TopProduct,
} from '../types/report'

export type ReceivablesData = {
  aging: AgingRow[] // siempre los 5 tramos, también los vacíos
  debtors: Debtor[] // los que más deben, de mayor a menor
}

export type PaymentMethodTotals = { method: string; payments: number; amount: number }

/** Totales de TODO lo vendido en el rango (no solo de los primeros de la lista). */
export type ProductSalesSummary = { products: number; quantity: number; total: number }

/** Lo vendido de un producto (o concepto libre) en un rango; `key` es su id, o 'd:' + descripción si es libre. */
export type ProductSold = { key: string; quantity: number; total: number }

// Citas agrupadas en la base (los días se cuentan en la zona horaria de la empresa)
export type AgendaBucketRow = { bucket: string; status: string; appointments: number; minutes: number }
export type AgendaResourceStatusRow = { resourceId: string | null; name: string | null; status: string; appointments: number; minutes: number }

export type UnsoldRow = { productId: string; sku: string; name: string; unit: string; stock: number; cost: number }

export interface IReportRepository {
  /** Facturado y acreditado por día o mes (solo períodos con movimiento). Las anuladas no cuentan. */
  salesBuckets(organizationId: string, range: DateRange, timezone: string, granularity: Granularity): Promise<SalesBucketRow[]>
  /** Cobros vigentes (no anulados) con fecha de cobro dentro del rango. */
  collected(organizationId: string, range: DateRange, timezone: string): Promise<number>
  /** Cobros vigentes (no anulados) con fecha de cobro dentro del rango, por forma de pago. Solo las que tienen cobros. */
  paymentsByMethod(organizationId: string, range: DateRange, timezone: string): Promise<PaymentMethodTotals[]>
  /** Productos vendidos en el rango, netos de notas de crédito, ya ordenados. */
  topProducts(
    organizationId: string,
    range: DateRange,
    timezone: string,
    rank: ProductRank,
    limit: number,
  ): Promise<TopProduct[]>
  /** Cuántos productos distintos se vendieron en el rango y cuánto suman, netos de notas de crédito. */
  productSummary(organizationId: string, range: DateRange, timezone: string): Promise<ProductSalesSummary>
  /** Lo vendido en el rango SOLO de las claves pedidas (para comparar con el período anterior). */
  productsSold(organizationId: string, range: DateRange, timezone: string, keys: string[]): Promise<ProductSold[]>
  /** Productos activos con control de stock y existencias que no tuvieron ventas en el rango, de mayor a menor valor en bodega. */
  unsoldProducts(organizationId: string, range: DateRange, timezone: string, limit: number): Promise<UnsoldRow[]>
  /** Citas del rango por día (o mes) y estado, con los minutos que suman. Se cuentan por el día de INICIO de la cita. */
  agendaBuckets(organizationId: string, range: DateRange, timezone: string, granularity: Granularity): Promise<AgendaBucketRow[]>
  /** Citas del rango por profesional (también los ya desactivados) y estado. */
  agendaByResource(organizationId: string, range: DateRange, timezone: string): Promise<AgendaResourceStatusRow[]>
  /** Citas no canceladas del rango por día de la semana (1 = lunes … 7 = domingo). */
  agendaByWeekday(organizationId: string, range: DateRange, timezone: string): Promise<{ weekday: number; appointments: number }[]>
  /** Citas no canceladas del rango por hora de inicio (0–23). */
  agendaByHour(organizationId: string, range: DateRange, timezone: string): Promise<{ hour: number; appointments: number }[]>
  /** Documentos emitidos con saldo pendiente al día `today` (YYYY-MM-DD de la empresa). */
  receivables(organizationId: string, today: string, debtorLimit: number): Promise<ReceivablesData>
}

// Fecha de calendario de la empresa de un instante guardado en UTC
const localDate = (tz: string, column: unknown) => sql`(timezone(${tz}, ${column}))::date`
const inRange = (tz: string, column: unknown, range: DateRange) =>
  sql`${localDate(tz, column)} between ${range.from}::date and ${range.to}::date`

const num = (value: string | number | null | undefined) => Number(value ?? 0)

// Piezas de la consulta de "vendido": una nota de crédito resta lo que acredita (cantidad e importes con signo negativo)
// y un producto es lo mismo que su id (o, si es un concepto libre, su descripción).
const soldPieces = () => {
  const sign = sql`(case when ${invoices.documentType} = 'credit_note' then -1 else 1 end)`
  return {
    key: sql`coalesce(${invoiceItems.productId}::text, 'd:' || ${invoiceItems.description})`,
    quantity: sql`sum(${invoiceItems.quantity} * ${sign})`,
    total: sql`sum(${invoiceItems.lineTotal} * ${sign})`,
  }
}
const soldWhere = (organizationId: string, range: DateRange, timezone: string) =>
  and(eq(invoices.organizationId, organizationId), eq(invoices.status, 'issued'), inRange(timezone, invoices.issuedAt, range))
const soldJoin = and(
  eq(invoices.organizationId, invoiceItems.organizationId),
  eq(invoices.id, invoiceItems.invoiceId),
)

export class ReportRepository implements IReportRepository {
  async paymentsByMethod(organizationId: string, range: DateRange, timezone: string): Promise<PaymentMethodTotals[]> {
    const rows = await db
      .select({
        method: invoicePayments.method,
        payments: sql<string>`count(*)`,
        amount: sql<string>`coalesce(sum(${invoicePayments.amount}), 0)`,
      })
      .from(invoicePayments)
      .where(
        and(
          eq(invoicePayments.organizationId, organizationId),
          isNull(invoicePayments.voidedAt),
          inRange(timezone, invoicePayments.paidAt, range),
        ),
      )
      .groupBy(invoicePayments.method)
    return rows.map((row): PaymentMethodTotals => ({ method: row.method, payments: num(row.payments), amount: num(row.amount) }))
  }

  async salesBuckets(organizationId: string, range: DateRange, timezone: string, granularity: Granularity) {
    const isNote = sql`${invoices.documentType} = 'credit_note'`
    const format = granularity === 'day' ? 'YYYY-MM-DD' : 'YYYY-MM'

    // Se agrupa por posición (1): repetir la expresión con parámetros en SELECT y en GROUP BY no se reconoce como la misma
    const rows = await db
      .select({
        bucket: sql<string>`to_char(timezone(${timezone}, ${invoices.issuedAt}), ${format})`,
        documents: sql<string>`count(*) filter (where not (${isNote}))`,
        invoicedTotal: sql<string>`coalesce(sum(${invoices.total}) filter (where not (${isNote})), 0)`,
        invoicedSubtotal: sql<string>`coalesce(sum(${invoices.subtotal}) filter (where not (${isNote})), 0)`,
        creditNotes: sql<string>`count(*) filter (where ${isNote})`,
        creditedTotal: sql<string>`coalesce(sum(${invoices.total}) filter (where ${isNote}), 0)`,
        creditedSubtotal: sql<string>`coalesce(sum(${invoices.subtotal}) filter (where ${isNote}), 0)`,
      })
      .from(invoices)
      .where(
        and(
          eq(invoices.organizationId, organizationId),
          eq(invoices.status, 'issued'),
          inRange(timezone, invoices.issuedAt, range),
        ),
      )
      .groupBy(sql`1`)
      .orderBy(sql`1`)

    return rows.map(
      (row): SalesBucketRow => ({
        bucket: row.bucket,
        documents: num(row.documents),
        invoicedTotal: num(row.invoicedTotal),
        invoicedSubtotal: num(row.invoicedSubtotal),
        creditNotes: num(row.creditNotes),
        creditedTotal: num(row.creditedTotal),
        creditedSubtotal: num(row.creditedSubtotal),
      }),
    )
  }

  async collected(organizationId: string, range: DateRange, timezone: string) {
    const [row] = await db
      .select({ total: sql<string>`coalesce(sum(${invoicePayments.amount}), 0)` })
      .from(invoicePayments)
      .where(
        and(
          eq(invoicePayments.organizationId, organizationId),
          isNull(invoicePayments.voidedAt),
          inRange(timezone, invoicePayments.paidAt, range),
        ),
      )
    return num(row?.total)
  }

  async topProducts(organizationId: string, range: DateRange, timezone: string, rank: ProductRank, limit: number) {
    // Una nota de crédito resta lo que acredita: cantidad e importes con signo negativo
    const sign = sql`(case when ${invoices.documentType} = 'credit_note' then -1 else 1 end)`
    const key = sql`coalesce(${invoiceItems.productId}::text, 'd:' || ${invoiceItems.description})`
    const quantity = sql`sum(${invoiceItems.quantity} * ${sign})`
    const total = sql`sum(${invoiceItems.lineTotal} * ${sign})`
    const net = sql`sum(${invoiceItems.lineNet} * ${sign})`
    const latest = (column: unknown) => sql`(array_agg(${column} order by ${invoices.issuedAt} desc))[1]`

    const rows = await db
      .select({
        productId: sql<string | null>`max(${invoiceItems.productId}::text)`,
        sku: sql<string | null>`${latest(invoiceItems.sku)}`,
        description: sql<string>`${latest(invoiceItems.description)}`,
        unit: sql<string>`${latest(invoiceItems.unit)}`,
        quantity: sql<string>`${quantity}`,
        total: sql<string>`${total}`,
        net: sql<string>`${net}`,
      })
      .from(invoiceItems)
      .innerJoin(
        invoices,
        and(eq(invoices.organizationId, invoiceItems.organizationId), eq(invoices.id, invoiceItems.invoiceId)),
      )
      .where(
        and(
          eq(invoices.organizationId, organizationId),
          eq(invoices.status, 'issued'),
          inRange(timezone, invoices.issuedAt, range),
        ),
      )
      .groupBy(key)
      // Lo que quedó totalmente acreditado (cantidad neta 0) no es "vendido"
      .having(sql`${quantity} > 0`)
      .orderBy(desc(rank === 'quantity' ? quantity : total), asc(sql`3`), asc(key))
      .limit(limit)

    return rows.map(
      (row): TopProduct => ({
        productId: row.productId,
        sku: row.sku,
        description: row.description,
        unit: row.unit,
        quantity: num(row.quantity),
        total: num(row.total),
        net: num(row.net),
      }),
    )
  }

  async productSummary(organizationId: string, range: DateRange, timezone: string): Promise<ProductSalesSummary> {
    const { key, quantity, total } = soldPieces()
    const sold = db
      .select({ quantity: sql<string>`${quantity}`.as('quantity'), total: sql<string>`${total}`.as('total') })
      .from(invoiceItems)
      .innerJoin(invoices, soldJoin)
      .where(soldWhere(organizationId, range, timezone))
      .groupBy(key)
      .having(sql`${quantity} > 0`) // lo totalmente acreditado no cuenta como vendido
      .as('sold')

    const [row] = await db
      .select({
        products: sql<string>`count(*)`,
        quantity: sql<string>`coalesce(sum(${sold.quantity}), 0)`,
        total: sql<string>`coalesce(sum(${sold.total}), 0)`,
      })
      .from(sold)
    return { products: num(row?.products), quantity: num(row?.quantity), total: num(row?.total) }
  }

  async productsSold(organizationId: string, range: DateRange, timezone: string, keys: string[]): Promise<ProductSold[]> {
    if (keys.length === 0) return []
    const { key, quantity, total } = soldPieces()
    const rows = await db
      .select({ key: sql<string>`${key}`, quantity: sql<string>`${quantity}`, total: sql<string>`${total}` })
      .from(invoiceItems)
      .innerJoin(invoices, soldJoin)
      .where(and(soldWhere(organizationId, range, timezone), sql`${key} in (${sql.join(keys.map((k) => sql`${k}`), sql`, `)})`))
      .groupBy(key)
      .having(sql`${quantity} > 0`)
    return rows.map((row): ProductSold => ({ key: row.key, quantity: num(row.quantity), total: num(row.total) }))
  }

  async unsoldProducts(organizationId: string, range: DateRange, timezone: string, limit: number): Promise<UnsoldRow[]> {
    const soldInRange = sql`exists (
      select 1 from ${invoiceItems}
      join ${invoices} on ${invoices.organizationId} = ${invoiceItems.organizationId} and ${invoices.id} = ${invoiceItems.invoiceId}
      where ${invoiceItems.organizationId} = ${products.organizationId}
        and ${invoiceItems.productId} = ${products.id}
        and ${invoices.status} = 'issued'
        and ${invoices.documentType} <> 'credit_note'
        and ${inRange(timezone, invoices.issuedAt, range)}
    )`
    const rows = await db
      .select({
        productId: products.id,
        sku: products.sku,
        name: products.name,
        unit: products.unit,
        stock: products.stockOnHand,
        cost: products.cost,
      })
      .from(products)
      .where(
        and(
          eq(products.organizationId, organizationId),
          eq(products.active, true),
          eq(products.trackStock, true),
          sql`${products.stockOnHand} > 0`,
          sql`not ${soldInRange}`,
        ),
      )
      .orderBy(desc(sql`${products.stockOnHand} * ${products.cost}`), asc(products.name), asc(products.id))
      .limit(limit)
    return rows.map((row): UnsoldRow => ({ ...row, stock: num(row.stock), cost: num(row.cost) }))
  }

  async agendaBuckets(organizationId: string, range: DateRange, timezone: string, granularity: Granularity): Promise<AgendaBucketRow[]> {
    const format = granularity === 'day' ? 'YYYY-MM-DD' : 'YYYY-MM'
    const bucket = sql<string>`to_char(timezone(${timezone}, ${appointments.startsAt}), ${format})`
    // Se agrupa por posición: repetir la expresión con parámetros en SELECT y en GROUP BY no se reconoce como la misma
    const rows = await db
      .select({
        bucket,
        status: appointments.status,
        appointments: sql<string>`count(*)`,
        minutes: sql<string>`coalesce(sum(extract(epoch from (${appointments.endsAt} - ${appointments.startsAt})) / 60), 0)`,
      })
      .from(appointments)
      .where(and(eq(appointments.organizationId, organizationId), inRange(timezone, appointments.startsAt, range)))
      .groupBy(sql`1`, sql`2`)
      .orderBy(sql`1`, sql`2`)
    return rows.map((row) => ({ bucket: row.bucket, status: row.status, appointments: num(row.appointments), minutes: num(row.minutes) }))
  }

  async agendaByResource(organizationId: string, range: DateRange, timezone: string): Promise<AgendaResourceStatusRow[]> {
    const rows = await db
      .select({
        resourceId: appointments.resourceId,
        name: agendaResources.name,
        status: appointments.status,
        appointments: sql<string>`count(*)`,
        minutes: sql<string>`coalesce(sum(extract(epoch from (${appointments.endsAt} - ${appointments.startsAt})) / 60), 0)`,
      })
      .from(appointments)
      .leftJoin(
        agendaResources,
        and(eq(agendaResources.organizationId, appointments.organizationId), eq(agendaResources.id, appointments.resourceId)),
      )
      .where(and(eq(appointments.organizationId, organizationId), inRange(timezone, appointments.startsAt, range)))
      .groupBy(appointments.resourceId, agendaResources.name, appointments.status)
      .orderBy(asc(agendaResources.name), asc(appointments.resourceId), asc(appointments.status))
    return rows.map((row) => ({ resourceId: row.resourceId, name: row.name, status: row.status, appointments: num(row.appointments), minutes: num(row.minutes) }))
  }

  async agendaByWeekday(organizationId: string, range: DateRange, timezone: string) {
    const weekday = sql<string>`extract(isodow from timezone(${timezone}, ${appointments.startsAt}))`
    const rows = await db
      .select({ weekday, appointments: sql<string>`count(*)` })
      .from(appointments)
      .where(and(eq(appointments.organizationId, organizationId), ne(appointments.status, 'canceled'), inRange(timezone, appointments.startsAt, range)))
      .groupBy(sql`1`)
      .orderBy(sql`1`)
    return rows.map((row) => ({ weekday: num(row.weekday), appointments: num(row.appointments) }))
  }

  async agendaByHour(organizationId: string, range: DateRange, timezone: string) {
    const hour = sql<string>`extract(hour from timezone(${timezone}, ${appointments.startsAt}))`
    const rows = await db
      .select({ hour, appointments: sql<string>`count(*)` })
      .from(appointments)
      .where(and(eq(appointments.organizationId, organizationId), ne(appointments.status, 'canceled'), inRange(timezone, appointments.startsAt, range)))
      .groupBy(sql`1`)
      .orderBy(sql`1`)
    return rows.map((row) => ({ hour: num(row.hour), appointments: num(row.appointments) }))
  }

  async receivables(organizationId: string, today: string, debtorLimit: number): Promise<ReceivablesData> {
    // Saldo = total − acreditado − cobrado. Solo documentos emitidos que no son notas de crédito y aún deben algo.
    const balance = sql`(${invoices.total} - ${invoices.creditTotal} - ${invoices.paidTotal})`
    const open = and(
      eq(invoices.organizationId, organizationId),
      eq(invoices.status, 'issued'),
      ne(invoices.documentType, 'credit_note'),
      sql`${balance} > 0`,
    )
    const late = sql`(${today}::date - ${invoices.dueDate})`
    const bucket = sql<string>`case
      when ${invoices.dueDate} is null or ${invoices.dueDate} >= ${today}::date then 'current'
      when ${late} <= 30 then 'd1_30'
      when ${late} <= 60 then 'd31_60'
      when ${late} <= 90 then 'd61_90'
      else 'd90_plus' end`

    const [agingRows, debtorRows] = await Promise.all([
      db
        .select({
          bucket,
          documents: sql<string>`count(*)`,
          amount: sql<string>`sum(${balance})`,
        })
        .from(invoices)
        .where(open)
        .groupBy(sql`1`),
      db
        .select({
          customerId: sql<string | null>`max(${invoices.customerId}::text)`,
          name: sql<string | null>`max(${invoices.customerName})`,
          documents: sql<string>`count(*)`,
          amount: sql<string>`sum(${balance})`,
          oldestDueDate: sql<string | null>`min(${invoices.dueDate})::text`,
        })
        .from(invoices)
        .where(open)
        .groupBy(sql`coalesce(${invoices.customerId}::text, ${invoices.customerName}, '')`)
        .orderBy(desc(sql`sum(${balance})`), asc(sql`min(${invoices.dueDate})`))
        .limit(debtorLimit),
    ])

    const byBucket = new Map(agingRows.map((row) => [row.bucket as AgingBucket, row]))
    const aging = AGING_BUCKETS.map(
      (name): AgingRow => ({
        bucket: name,
        documents: num(byBucket.get(name)?.documents),
        amount: num(byBucket.get(name)?.amount),
      }),
    )

    return {
      aging,
      debtors: debtorRows.map(
        (row): Debtor => ({
          customerId: row.customerId,
          name: row.name ?? '',
          documents: num(row.documents),
          amount: num(row.amount),
          oldestDueDate: row.oldestDueDate,
        }),
      ),
    }
  }
}

export const reportRepository = new ReportRepository()
