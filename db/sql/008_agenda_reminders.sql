-- 008_agenda_reminders.sql — Agenda: recordatorios a clientes (asistidos por WhatsApp).
--
-- appointments.contact_phone: teléfono de contacto de quien NO es un cliente registrado (el de un cliente se lee de
--   customers.phone). Texto libre de hasta 30 caracteres; la aplicación lo normaliza al armar el enlace de WhatsApp.
-- agenda_settings: ajustes de la agenda por empresa. Hoy solo la plantilla del mensaje del recordatorio; NULL = se usa el
--   texto por defecto de la aplicación.
-- appointment_reminders: qué citas ya se avisaron, una fila por cita. starts_at guarda la hora que tenía la cita cuando se
--   avisó: si después se reprograma, ya no coincide con appointments.starts_at y el aviso vuelve a quedar pendiente.
--   Al borrar la cita se borra su aviso.
--
-- Idempotente y en una sola transacción. Supone que ya existen organizations, appointments y auth.users.
-- RLS: activado y SIN políticas, a propósito: solo el servidor (conexión directa) usa estas tablas.
begin;

alter table public.appointments add column if not exists contact_phone text;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'appointments_contact_phone_check') then
    alter table public.appointments
      add constraint appointments_contact_phone_check check (contact_phone is null or length(contact_phone) <= 30);
  end if;
end $$;

create table if not exists public.agenda_settings (
  organization_id uuid primary key references public.organizations(id) on delete cascade,
  reminder_template text constraint agenda_settings_template_check check (reminder_template is null or length(btrim(reminder_template)) between 1 and 1000),
  updated_at timestamptz not null default now()
);

create table if not exists public.appointment_reminders (
  appointment_id uuid primary key references public.appointments(id) on delete cascade,
  organization_id uuid not null references public.organizations(id) on delete cascade,
  starts_at timestamptz not null,
  sent_by uuid references auth.users(id) on delete set null,
  sent_at timestamptz not null default now()
);

create index if not exists appointment_reminders_org_idx on public.appointment_reminders (organization_id);

alter table public.agenda_settings enable row level security;
alter table public.appointment_reminders enable row level security;

commit;
