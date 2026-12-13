import { pgTable, uuid, text, boolean, jsonb, timestamp, unique, index } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { authUsers } from "drizzle-orm/supabase";

export const organizations = pgTable("organizations", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  slug: text("slug").notNull().unique(),
  ownerUserId: uuid("owner_user_id")
    .notNull()
    .references(() => authUsers.id),
  legalName: text("legal_name"),
  taxId: text("tax_id"),
  businessActivity: text("business_activity"),
  address: text("address"),
  commune: text("commune"),
  region: text("region"),
  phone: text("phone"),
  contactEmail: text("contact_email"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

export const organizationMembers = pgTable(
  "organization_members",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id),
    userId: uuid("user_id")
      .notNull()
      .references(() => authUsers.id),
    role: text("role").notNull().default("member"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    unique().on(t.organizationId, t.userId),
    // db/sql/009: "mis empresas" filtra solo por usuario
    index("organization_members_user_idx").on(t.userId, t.createdAt),
  ]
);

export const organizationModules = pgTable(
  "organization_modules",
  {
  id: uuid("id").primaryKey().defaultRandom(),
  organizationId: uuid("organization_id")
    .notNull()
    .references(() => organizations.id),
  moduleKey: text("module_key").notNull(),
  enabled: boolean("enabled").notNull().default(true),
  settings: jsonb("settings").notNull().default(sql`'{}'::jsonb`),
  // Hasta cuándo está pagado el módulo. null = sin vencimiento (empresas anteriores al cobro)
  paidUntil: timestamp("paid_until", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  // db/sql/009: los módulos de la empresa se leen en cada render del layout
  (t) => [index("organization_modules_org_module_idx").on(t.organizationId, t.moduleKey)]
);

export const organizationInvitations = pgTable("organization_invitations", {
  id: uuid("id").primaryKey().defaultRandom(),
  organizationId: uuid("organization_id")
    .notNull()
    .references(() => organizations.id, { onDelete: "cascade" }),
  role: text("role").notNull(),
  tokenHash: text("token_hash").notNull().unique(),
  createdBy: uuid("created_by").references(() => authUsers.id, { onDelete: "set null" }),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  acceptedBy: uuid("accepted_by").references(() => authUsers.id, { onDelete: "set null" }),
  acceptedAt: timestamp("accepted_at", { withTimezone: true }),
  revokedAt: timestamp("revoked_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});