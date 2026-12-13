-- 009_performance_indexes.sql — Índices para las consultas que se repiten en CADA página del dashboard.
--
-- organization_members (user_id, created_at): "mis empresas" (selector de empresa del menú). Filtra solo por usuario y ordena
--   por fecha de ingreso; el único índice que había empezaba por organization_id.
-- organization_modules (organization_id, module_key): los módulos de la empresa, que se leen en cada render del layout
--   (permisos y avisos de suscripción). No es único a propósito: si tu base no tiene duplicados puedes cambiarlo a UNIQUE
--   (ver la consulta de comprobación al final).
-- invoices_org_due_idx: facturas emitidas con saldo pendiente y fecha de vencimiento, para la campana (vencidas / por vencer)
--   y las cuentas por cobrar. Índice PARCIAL: solo contiene las filas que esa consulta mira, así que es pequeño y no crece
--   con las facturas ya cobradas. El WHERE es el mismo de NotificationRepository.dueSummary: si cambias uno, cambia el otro.
--
-- Idempotente y en una sola transacción. Supone que ya existen organization_members, organization_modules e invoices.
-- La búsqueda por texto (ILIKE '%…%') se resuelve aparte, en optional/009_trigram_search.sql.
begin;

-- (to_regclass: en algunos esqueletos de prueba esa tabla no existe; en la base real sí)
do $$
begin
  if to_regclass('public.organization_members') is not null then
    create index if not exists organization_members_user_idx
      on public.organization_members (user_id, created_at);
  end if;
end $$;

create index if not exists organization_modules_org_module_idx
  on public.organization_modules (organization_id, module_key);

create index if not exists invoices_org_due_idx
  on public.invoices (organization_id, due_date)
  where status = 'issued'
    and document_type <> 'credit_note'
    and payment_status in ('unpaid', 'partial')
    and due_date is not null;

commit;

-- Comprobación opcional (módulos duplicados por empresa). Si no devuelve filas, el índice de módulos puede ser UNIQUE:
--   select organization_id, module_key, count(*) from public.organization_modules group by 1, 2 having count(*) > 1;
