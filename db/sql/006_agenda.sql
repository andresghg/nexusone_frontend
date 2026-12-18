-- 006_agenda.sql — Agenda (módulo Gestión): citas y profesionales.
--
-- agenda_resources: "profesionales" (o recursos: una silla, una sala) de una empresa. Son opcionales: una empresa que
--   no crea ninguno usa una sola agenda, con las citas sin profesional. Se archivan (active = false) en vez de borrarse
--   para no perder el historial de sus citas.
-- appointments: citas. La hora se guarda como instante (timestamptz); la pantalla la muestra en la zona de la empresa.
--   El cruce de horarios NO se impide aquí: se avisa en la aplicación y se puede guardar igual (sobrecupo, dos sillas).
--
-- Idempotente y en una sola transacción. Supone que ya existen organizations, customers y auth.users.
-- RLS: activado y SIN políticas, a propósito: solo el servidor (conexión directa) usa estas tablas.
begin;

create table if not exists public.agenda_resources (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  name text not null constraint agenda_resources_name_check check (length(btrim(name)) between 1 and 60),
  color text not null default 'slate'
    constraint agenda_resources_color_check check (color in ('slate', 'red', 'orange', 'amber', 'green', 'teal', 'blue', 'violet', 'pink')),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  constraint agenda_resources_org_id_key unique (organization_id, id)
);

-- No puede haber dos profesionales activos con el mismo nombre en la empresa (sin importar mayúsculas ni espacios)
create unique index if not exists agenda_resources_active_name_key
  on public.agenda_resources (organization_id, lower(btrim(name))) where active;

create table if not exists public.appointments (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  resource_id uuid,
  customer_id uuid,
  title text not null constraint appointments_title_check check (length(btrim(title)) between 1 and 120),
  contact_name text constraint appointments_contact_name_check check (contact_name is null or length(contact_name) <= 120),
  notes text constraint appointments_notes_check check (notes is null or length(notes) <= 2000),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  status text not null default 'scheduled'
    constraint appointments_status_check check (status in ('scheduled', 'completed', 'canceled', 'no_show')),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint appointments_range_check check (ends_at > starts_at and ends_at - starts_at <= interval '24 hours'),
  constraint appointments_resource_fkey foreign key (organization_id, resource_id) references public.agenda_resources (organization_id, id),
  constraint appointments_customer_fkey foreign key (organization_id, customer_id) references public.customers (organization_id, id)
);

create index if not exists appointments_org_starts_idx on public.appointments (organization_id, starts_at);
create index if not exists appointments_org_resource_starts_idx on public.appointments (organization_id, resource_id, starts_at);
create index if not exists appointments_customer_idx on public.appointments (organization_id, customer_id) where customer_id is not null;

alter table public.agenda_resources enable row level security;
alter table public.appointments enable row level security;

commit;
