import { sql } from "drizzle-orm";
import { boolean, foreignKey, index, pgTable, primaryKey, smallint, text, timestamp, unique, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { authUsers } from "drizzle-orm/supabase";
import { customers } from "./billing";
import { organizations } from "./organization";

export const agendaResources = pgTable(
  "agenda_resources",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    color: text("color").notNull().default("slate"),
    active: boolean("active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    unique("agenda_resources_org_id_key").on(t.organizationId, t.id),
    uniqueIndex("agenda_resources_active_name_key")
      .on(t.organizationId, sql`lower(btrim(${t.name}))`)
      .where(sql`${t.active}`),
  ],
);

export const appointments = pgTable(
  "appointments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    resourceId: uuid("resource_id"),
    customerId: uuid("customer_id"),
    title: text("title").notNull(),
    contactName: text("contact_name"),
    contactPhone: text("contact_phone"),
    notes: text("notes"),
    startsAt: timestamp("starts_at", { withTimezone: true }).notNull(),
    endsAt: timestamp("ends_at", { withTimezone: true }).notNull(),
    status: text("status").notNull().default("scheduled"), // scheduled | completed | canceled | no_show
    createdBy: uuid("created_by").references(() => authUsers.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    foreignKey({ name: "appointments_resource_fkey", columns: [t.organizationId, t.resourceId], foreignColumns: [agendaResources.organizationId, agendaResources.id] }),
    foreignKey({ name: "appointments_customer_fkey", columns: [t.organizationId, t.customerId], foreignColumns: [customers.organizationId, customers.id] }),
    index("appointments_org_starts_idx").on(t.organizationId, t.startsAt),
    index("appointments_org_resource_starts_idx").on(t.organizationId, t.resourceId, t.startsAt),
  ],
);

// Horario de atención por día (1 = lunes … 7 = domingo). Minutos desde las 00:00 locales; NULL en ambos = día cerrado.
export const agendaHours = pgTable(
  "agenda_hours",
  {
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    weekday: smallint("weekday").notNull(),
    openMinute: smallint("open_minute"),
    closeMinute: smallint("close_minute"),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [primaryKey({ name: "agenda_hours_pkey", columns: [t.organizationId, t.weekday] })],
);

// Ajustes de la agenda por empresa. reminderTemplate null = el texto por defecto de la aplicación.
export const agendaSettings = pgTable("agenda_settings", {
  organizationId: uuid("organization_id")
    .primaryKey()
    .references(() => organizations.id, { onDelete: "cascade" }),
  reminderTemplate: text("reminder_template"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

// Citas ya avisadas (una fila por cita). startsAt = la hora de la cita cuando se avisó: si se reprograma, el aviso deja de valer.
export const appointmentReminders = pgTable("appointment_reminders", {
  appointmentId: uuid("appointment_id")
    .primaryKey()
    .references(() => appointments.id, { onDelete: "cascade" }),
  organizationId: uuid("organization_id")
    .notNull()
    .references(() => organizations.id, { onDelete: "cascade" }),
  startsAt: timestamp("starts_at", { withTimezone: true }).notNull(),
  sentBy: uuid("sent_by").references(() => authUsers.id, { onDelete: "set null" }),
  sentAt: timestamp("sent_at", { withTimezone: true }).defaultNow().notNull(),
});
