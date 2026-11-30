-- 005_module_payments.sql — Activación de módulos mediante pago (parte 1: solo datos).
--
-- 1) organization_modules.paid_until: hasta cuándo está pagado el módulo de esa empresa.
--    NULL = sin vencimiento: así quedan las empresas que ya existen, que no se bloquean al lanzar el cobro.
--    Lo que pasa al vencer (gracia y solo lectura) se calcula en la aplicación con esta fecha: no hay procesos programados.
-- 2) module_orders: órdenes de pago de módulos de UNA empresa. Guardan una foto de lo que se cobró (items y total),
--    de modo que un cambio posterior de precios no altera lo ya pagado. El total lo calcula siempre el servidor.
--    Una orden nace 'pending' y termina en un estado final ('paid', 'failed', 'expired', 'canceled'); después no se
--    puede tocar. La confirmación de un pago es idempotente: (provider, provider_reference) es único.
--
-- Idempotente y en una sola transacción. Supone que ya existen organizations, organization_modules y auth.users.
-- RLS: la tabla queda con RLS activado y SIN políticas, a propósito: solo el servidor (conexión directa) la lee y
-- escribe; ningún cliente de Supabase con la clave pública puede verla.
begin;

alter table public.organization_modules add column if not exists paid_until timestamptz;

create table if not exists public.module_orders (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  status text not null default 'pending'
    constraint module_orders_status_check check (status in ('pending', 'paid', 'failed', 'expired', 'canceled')),
  currency text not null constraint module_orders_currency_check check (currency ~ '^[A-Z]{3}$'),
  total_amount bigint not null constraint module_orders_total_check check (total_amount > 0),
  months integer not null constraint module_orders_months_check check (months between 1 and 12),
  items jsonb not null
    constraint module_orders_items_check check (jsonb_typeof(items) = 'array' and jsonb_array_length(items) > 0),
  provider text not null constraint module_orders_provider_check check (length(btrim(provider)) > 0),
  provider_reference text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  paid_at timestamptz,
  constraint module_orders_expiry_check check (expires_at > created_at),
  constraint module_orders_paid_at_check check ((status = 'paid') = (paid_at is not null))
);

create unique index if not exists module_orders_provider_ref_key
  on public.module_orders (provider, provider_reference) where provider_reference is not null;
create index if not exists module_orders_org_created_idx
  on public.module_orders (organization_id, created_at desc);
create index if not exists module_orders_pending_expiry_idx
  on public.module_orders (expires_at) where status = 'pending';

alter table public.module_orders enable row level security;

-- Una orden no se borra ni se edita: solo avanza de 'pending' a un estado final, y puede recibir la referencia
-- del proveedor una única vez. Lo que dispara el sistema por debajo (borrar la empresa, o un usuario que se
-- elimina y deja created_by en NULL) pasa, porque corre dentro de otro trigger.
create or replace function public.module_orders_guard() returns trigger language plpgsql as $function$
begin
  if tg_op = 'DELETE' then
    if pg_trigger_depth() = 1 then
      raise exception 'Una orden de pago no se puede eliminar' using errcode = 'check_violation';
    end if;
    return old;
  end if;

  if pg_trigger_depth() > 1 then
    return new;
  end if;

  if new.id is distinct from old.id
     or new.organization_id is distinct from old.organization_id
     or new.currency is distinct from old.currency
     or new.total_amount is distinct from old.total_amount
     or new.months is distinct from old.months
     or new.items is distinct from old.items
     or new.provider is distinct from old.provider
     or new.created_by is distinct from old.created_by
     or new.created_at is distinct from old.created_at
     or new.expires_at is distinct from old.expires_at then
    raise exception 'Una orden de pago no se puede modificar (solo su estado)' using errcode = 'check_violation';
  end if;

  if old.status <> 'pending' then
    raise exception 'La orden de pago ya está cerrada y no se puede modificar' using errcode = 'check_violation';
  end if;

  if old.provider_reference is not null and new.provider_reference is distinct from old.provider_reference then
    raise exception 'La referencia del proveedor no se puede cambiar' using errcode = 'check_violation';
  end if;

  return new;
end
$function$;

drop trigger if exists module_orders_guard_trg on public.module_orders;
create trigger module_orders_guard_trg before delete or update on public.module_orders
  for each row execute function public.module_orders_guard();

commit;
