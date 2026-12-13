-- 010_stock_on_hand.sql — Stock actual guardado en el producto (products.stock_on_hand).
--
-- Antes el stock se calculaba sumando TODOS los movimientos de la empresa (listado de inventario, buscador de
-- productos de la factura, insignia de "stock bajo" del menú en cada página…): cuanto más historial, más lento.
-- Ahora cada producto guarda su saldo y un trigger lo mantiene al día cada vez que se inserta un movimiento.
-- stock_movements sigue siendo el libro contable (la verdad); stock_on_hand es su suma, siempre actualizada.
--
-- El trigger corre en la MISMA transacción que el movimiento, así que cualquier camino que escriba movimientos
-- (ajustes, emisión, anulación, notas de crédito, stock inicial) queda cubierto sin tocar código.
-- Cubre también UPDATE y DELETE de movimientos (hoy la aplicación no los usa) para que el saldo no se desvíe.
--
-- Idempotente y en una sola transacción. Bloquea unos instantes las ESCRITURAS de stock_movements mientras calcula el
-- saldo inicial (las lecturas siguen funcionando), para que ningún movimiento se pierda entre el cálculo y el trigger.
-- Supone que ya existen products y stock_movements.
begin;

alter table public.products add column if not exists stock_on_hand numeric(14,3) not null default 0;

lock table public.stock_movements in share row exclusive mode;

update public.products p
   set stock_on_hand = s.total
  from (
    select organization_id, product_id, sum(delta) as total
      from public.stock_movements
     group by organization_id, product_id
  ) s
 where s.organization_id = p.organization_id
   and s.product_id = p.id
   and p.stock_on_hand is distinct from s.total;

create or replace function public.stock_movements_apply_delta() returns trigger
language plpgsql as $$
begin
  if tg_op in ('UPDATE', 'DELETE') then
    update public.products
       set stock_on_hand = stock_on_hand - old.delta
     where organization_id = old.organization_id and id = old.product_id;
  end if;
  if tg_op in ('INSERT', 'UPDATE') then
    update public.products
       set stock_on_hand = stock_on_hand + new.delta
     where organization_id = new.organization_id and id = new.product_id;
  end if;
  return null;
end $$;

drop trigger if exists stock_movements_apply_delta on public.stock_movements;
create trigger stock_movements_apply_delta
  after insert or update or delete on public.stock_movements
  for each row execute function public.stock_movements_apply_delta();

commit;

-- Comprobación (debe devolver 0 filas: ningún producto con el saldo desviado de sus movimientos):
--   select p.id, p.stock_on_hand, coalesce(s.total, 0) as real
--     from public.products p
--     left join (select organization_id, product_id, sum(delta) total from public.stock_movements group by 1, 2) s
--       on s.organization_id = p.organization_id and s.product_id = p.id
--    where p.stock_on_hand <> coalesce(s.total, 0);
