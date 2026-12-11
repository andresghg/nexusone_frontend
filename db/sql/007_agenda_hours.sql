-- 007_agenda_hours.sql — Agenda: horario de atención por día de la semana.
--
-- agenda_hours: una fila por empresa y día (weekday 1 = lunes … 7 = domingo, como ISO). Los minutos cuentan desde las
--   00:00 hora local de la empresa (540 = 09:00). Un día cerrado se guarda con open_minute y close_minute en NULL.
--   Una empresa sin filas usa el horario por defecto de la aplicación (08:00 a 20:00 todos los días).
-- Este horario solo decide qué horas muestra la grilla (y, más adelante, qué horas ofrece la reserva pública): NO impide
--   agendar citas fuera de él, y una cita fuera del horario se sigue viendo.
--
-- Idempotente y en una sola transacción. Supone que ya existe organizations.
-- RLS: activado y SIN políticas, a propósito: solo el servidor (conexión directa) usa esta tabla.
begin;

create table if not exists public.agenda_hours (
  organization_id uuid not null references public.organizations(id) on delete cascade,
  weekday smallint not null constraint agenda_hours_weekday_check check (weekday between 1 and 7),
  open_minute smallint,
  close_minute smallint,
  updated_at timestamptz not null default now(),
  constraint agenda_hours_pkey primary key (organization_id, weekday),
  -- Cerrado (ambos NULL) o abierto: de 00:00 a 24:00, de 15 en 15 minutos, y cerrando después de abrir
  constraint agenda_hours_range_check check (
    (open_minute is null and close_minute is null)
    or (
      open_minute is not null and close_minute is not null
      and open_minute >= 0 and close_minute <= 1440
      and open_minute < close_minute
      and open_minute % 15 = 0 and close_minute % 15 = 0
    )
  )
);

alter table public.agenda_hours enable row level security;

commit;
