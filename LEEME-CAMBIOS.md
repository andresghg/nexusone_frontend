# Optimización de NexusOne (fases 0 a 8)

Copia estos archivos sobre tu repo (misma ruta) y borra los dos que se indican abajo. Luego:

## 1. Borrar
- `landing-rediseno.patch`
- `tsconfig.tsbuildinfo` (ya está en `.gitignore`; en git: `git rm --cached tsconfig.tsbuildinfo`)

## 2. Instalar
`npm install` (se quitaron `sonner`, `date-fns`, `next-themes`, `tw-animate-css`; el `package-lock.json` va incluido).

## 3. Base de datos (SQL Editor de Supabase, en este orden)
1. `db/sql/009_performance_indexes.sql`
2. `db/sql/010_stock_on_hand.sql` — **despliega el código y esta migración juntos**: el código nuevo lee `products.stock_on_hand`.
   Al final trae una consulta de comprobación (debe devolver 0 filas).
3. Opcional, solo con tablas grandes: `db/sql/optional/009_trigram_search.sql`

## 4. Comprobar en tu máquina
- `npm run build` (la fuente Inter se descarga de Google al compilar; yo no pude probar esa parte sin internet).
- En Supabase: Authentication → JWT Keys. Si usas claves asimétricas, `getClaims()` no hace viaje a Auth; si no, funciona igual pero sin esa mejora.
- Probar a mano: iniciar sesión, cambiar de empresa, emitir una factura con stock, anularla, y el pago simulado de un módulo.

## 5. Después
- `npm run perf:bundle -- --budget=160` tras cada `build`.
- Guía para los módulos nuevos: `docs/RENDIMIENTO.md`.
