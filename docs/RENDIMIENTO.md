# Reglas de rendimiento para módulos nuevos

Resumen de lo que se aprendió al optimizar el proyecto. Cada regla evita un problema que ya existió y se corrigió.
Antes de dar por terminado un módulo: `npm run build && npm run perf:bundle` y repasa la lista del final.

## 1. Acceso y sesión (lo que corre en cada página)

- La página hace `await requirePermission(slug, '<permiso>')` y después `getCurrentAccess(slug)`. Ambos comparten el resultado
  dentro del request (React `cache`): **no** consultes membresía, rol ni módulos por tu cuenta.
- Los services autorizan con `accessService.authorize(userId, organizationId, permiso)`. Esa llamada reutiliza el acceso ya
  calculado: no cuesta consultas extra, así que puedes llamarla en cada método sin miedo.
- Usuario en el servidor: `getAuthUserId()` / `getSessionUser()` (leen el JWT, sin viaje a Supabase Auth). Para acciones
  que mueven dinero, roles o invitaciones usa `getVerifiedUserId()` (consulta a Auth y detecta sesiones revocadas).
- Si agregas una ruta que usa sesión, súmala al `matcher` de `proxy.ts`. Las rutas públicas **no** deben pasar por el proxy
  (la landing es estática por eso).

## 2. Consultas

- Todo índice y toda consulta empiezan por `organization_id`. Una tabla nueva trae sus índices en el mismo SQL de la migración.
- Las listas se paginan **en el servidor** (`LIMIT/OFFSET` con orden estable que desempata por `id`) y su estado vive en la URL.
- `ILIKE '%texto%'` no usa índices normales. Si la tabla puede pasar de unos miles de filas, agrega el índice de trigramas
  (ver `db/sql/optional/009_trigram_search.sql`).
- **No sumes historial en una ruta caliente** (layout, listados, buscadores). Si necesitas un total que crece con el tiempo, guárdalo
  en una columna que mantenga un trigger, como `products.stock_on_hand` (`db/sql/010_stock_on_hand.sql`): el libro de movimientos
  sigue siendo la verdad y el saldo es su suma.
- Consultas independientes van en un `Promise.all`; si una depende de otra, pregúntate si un `JOIN` la evita.
- Mide antes de optimizar: envuelve con `timed('modulo.operacion', () => …)` (`src/lib/timing.ts`) y arranca con `PERF_LOG=1`.

## 3. Pintar rápido

- Cada módulo con consultas pesadas trae su `loading.tsx` (el del dashboard ya cubre el caso genérico).
- Lo que no es imprescindible para pintar el menú o la página (insignias, avisos, resúmenes) se manda por streaming:
  se crea la promesa en el servidor, **sin `await`**, y el componente cliente la lee con `useResolved` (ver `DashboardShell`).
  Captura el error con `.catch` en el servidor para que una falla no rompa la página.
- El `layout` solo espera lo imprescindible.

## 4. JavaScript del cliente

- zod: siempre `import * as z from 'zod'` (otras formas incluyen los textos de error de todos los idiomas: +80 KB gzip).
- Librerías pesadas (gráficos, editores, Excel, mapas) se cargan con `next/dynamic` en el componente que las usa, nunca
  desde un archivo que usen muchas pantallas. `recharts` ya está así en Reportes.
- Un componente cliente no importa services, repositorios ni `@/db`. Pasa datos ya resueltos por props.
- Los avisos (`react-hot-toast`) los monta el layout que los necesita (`<AppToaster />`); la landing pública no los carga.
- Presupuesto: ninguna ruta pasa de **160 KB gzip** de JS propio (hoy la mayor es inventario, ~151 KB). Compruébalo con
  `npm run build && npm run perf:bundle -- --budget=160` (falla si alguna ruta lo supera).

## 5. Base de datos y migraciones

- SQL nuevo en `db/sql/NNN_nombre.sql`: idempotente, en una transacción, con RLS activado, y documentado en `db/sql/README.md`.
- Lo que no pueda correr en PGlite (extensiones como `pg_trgm`) va en `db/sql/optional/`.
- El esquema de Drizzle (`src/db/schema/`) refleja los índices y columnas nuevos.
- La aplicación **nunca** escribe columnas que mantiene un trigger (`stock_on_hand`).

## 6. Despliegue

- Aloja la app en la **misma región** que el proyecto de Supabase (desde Chile, São Paulo suele ser la más cercana): cada consulta
  paga la latencia de ida y vuelta, y una página hace varias.
- En hosting serverless fija `DB_POOL_MAX` (3 a 5) para no agotar las conexiones del pooler.

## Lista antes de dar por terminado un módulo

- [ ] La página usa `requirePermission` + `getCurrentAccess`; los services usan `authorize`.
- [ ] Listas paginadas en servidor, con índice que empieza por `organization_id`.
- [ ] Nada de agregados sobre historial en layout, listados o buscadores.
- [ ] `loading.tsx` si la página consulta mucho; avisos secundarios por streaming.
- [ ] Sin librerías pesadas importadas de forma estática en el cliente.
- [ ] `npm run build && npm run perf:bundle -- --budget=160` en verde.
- [ ] Tests junto al código (y de integración si toca dinero, stock o fechas).
