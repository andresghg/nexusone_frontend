-- optional/009_trigram_search.sql — Búsqueda por texto rápida (ILIKE '%texto%') con índices de trigramas.
--
-- Los buscadores de productos, clientes y facturas usan ILIKE '%texto%', que un índice normal no puede usar: Postgres lee
-- todas las filas de la empresa. Con pg_trgm + GIN la búsqueda usa el índice. Solo vale la pena cuando las tablas son
-- grandes (miles de productos o facturas); con pocas filas Postgres seguirá prefiriendo leer la tabla y está bien.
--
-- OPCIONAL y fuera de los tests: vive en esta subcarpeta para que PGlite (que no trae pg_trgm) no la cargue.
-- Ejecútala en el SQL Editor de Supabase cuando lo necesites. Idempotente. Cuesta algo de espacio y de tiempo al escribir.
-- Detecta en qué esquema quedó pg_trgm (en Supabase suele ser "extensions").
do $$
declare
  ext_schema text;
begin
  if not exists (select 1 from pg_extension where extname = 'pg_trgm') then
    create extension pg_trgm with schema extensions;
  end if;

  select n.nspname into ext_schema
  from pg_extension e join pg_namespace n on n.oid = e.extnamespace
  where e.extname = 'pg_trgm';

  execute format('create index if not exists products_name_trgm_idx on public.products using gin (name %I.gin_trgm_ops)', ext_schema);
  execute format('create index if not exists products_sku_trgm_idx on public.products using gin (sku %I.gin_trgm_ops)', ext_schema);
  execute format('create index if not exists products_barcode_trgm_idx on public.products using gin (barcode %I.gin_trgm_ops)', ext_schema);
  execute format('create index if not exists customers_name_trgm_idx on public.customers using gin (name %I.gin_trgm_ops)', ext_schema);
  execute format('create index if not exists invoices_customer_name_trgm_idx on public.invoices using gin (customer_name %I.gin_trgm_ops)', ext_schema);
end $$;
