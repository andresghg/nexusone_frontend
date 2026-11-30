import { sql } from "drizzle-orm";
import { bigint, index, integer, jsonb, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { authUsers } from "drizzle-orm/supabase";
import { organizations } from "./organization";

// Foto de lo que se cobró por cada módulo: un cambio posterior de precios no altera una orden ya creada
export type ModuleOrderItem = { module: string; name: string; unitPrice: number; amount: number };

export const moduleOrders = pgTable(
  "module_orders",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    status: text("status").notNull().default("pending"), // pending | paid | failed | expired | canceled
    currency: text("currency").notNull(),
    totalAmount: bigint("total_amount", { mode: "number" }).notNull(),
    months: integer("months").notNull(),
    items: jsonb("items").$type<ModuleOrderItem[]>().notNull(),
    provider: text("provider").notNull(),
    providerReference: text("provider_reference"),
    createdBy: uuid("created_by").references(() => authUsers.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    paidAt: timestamp("paid_at", { withTimezone: true }),
  },
  (t) => [
    uniqueIndex("module_orders_provider_ref_key")
      .on(t.provider, t.providerReference)
      .where(sql`${t.providerReference} is not null`),
    index("module_orders_org_created_idx").on(t.organizationId, t.createdAt.desc()),
    index("module_orders_pending_expiry_idx")
      .on(t.expiresAt)
      .where(sql`${t.status} = 'pending'`),
  ],
);
