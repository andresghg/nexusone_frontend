# SQL del proyecto (`db/sql/`)

El esquema de la base **vive en Supabase** y se cambia con SQL escrito a mano, que se ejecuta en el **SQL Editor**.
No se usa `drizzle-kit push` ni migraciones automáticas. Los archivos de esta carpeta existen para **versionar** el
esquema y para que los tests de integración (PGlite) tengan sobre qué correr.

## Qué se ejecuta en producción y qué no

| Archivo | ¿Se ejecuta en producción? | Qué es |
|---|---|---|
| `001_billing.sql` | **No** | **Reconstrucción** (2026-11-20) del estado de la base antes de las notas de crédito: tablas de facturación, cobros, impuesto por producto, claves, índices, CHECK y triggers. Reemplaza a los antiguos `001`, `002` y `003`, que **ya se aplicaron** en producción pero no estaban en el repositorio. Está hecho a partir de `src/db/schema/billing.ts` y de las definiciones reales extraídas de la base. |
| `004_credit_notes.sql` | Sí (**ya aplicado**) | Notas de crédito: columnas nuevas en `invoices`, triggers de topes e inmutabilidad. Idempotente y en una sola transacción. |
| `006_agenda.sql` | Sí (**por aplicar**) | Agenda (módulo Gestión): tablas `agenda_resources` (profesionales, opcionales) y `appointments` (citas), con restricciones, claves foráneas compuestas `(organization_id, id)` hacia profesionales y clientes, y RLS activado sin políticas (solo el servidor las usa). Idempotente y en una sola transacción. Requiere `001` (clientes). |
| `007_agenda_hours.sql` | Sí (**por aplicar**) | Horario de atención de la agenda: tabla `agenda_hours` (una fila por empresa y día de la semana, 1 = lunes … 7 = domingo; minutos desde las 00:00 locales; un día cerrado tiene ambos minutos en NULL), con CHECK de rango y de cuartos de hora, y RLS activado sin políticas. Una empresa sin filas usa 08:00 a 20:00. No impide agendar fuera del horario. Idempotente y en una sola transacción. Requiere `organizations`. |
| `008_agenda_reminders.sql` | Sí (**por aplicar**) | Recordatorios de la agenda (asistidos por WhatsApp): columna `appointments.contact_phone` (teléfono de quien no es cliente registrado, hasta 30 caracteres); `agenda_settings` (plantilla del mensaje por empresa, NULL = texto por defecto, de 1 a 1000 caracteres); `appointment_reminders` (una fila por cita avisada, con la hora que tenía la cita: si se reprograma, el aviso deja de valer). RLS activado sin políticas. Idempotente y en una sola transacción. Requiere `007`/`006`, `organizations` y `auth.users`. |
| `009_performance_indexes.sql` | Sí (**por aplicar**) | Índices de rendimiento: `organization_members (user_id, created_at)` ("mis empresas"), `organization_modules (organization_id, module_key)` (módulos del layout) e `invoices_org_due_idx` (parcial: emitidas con saldo y vencimiento, para la campana). Idempotente y en una sola transacción. Va con `optional/009_trigram_search.sql` (índices `pg_trgm` para ILIKE; opcional, solo con tablas grandes; no lo cargan los tests). |
| `010_stock_on_hand.sql` | Sí (**por aplicar**, después de `009`) | Stock guardado en el producto: columna `products.stock_on_hand` con el saldo inicial calculado de `stock_movements` y un trigger que la mantiene al día en cada movimiento (insertar, corregir o borrar). Deja de sumarse todo el historial en cada lista, búsqueda y en la insignia del menú. Idempotente y en una sola transacción; bloquea unos instantes las escrituras de `stock_movements` mientras calcula el saldo inicial. Trae una consulta de comprobación al final (debe dar 0 filas). **Despliega el código y esta migración juntos**: el código nuevo lee `stock_on_hand`. |
| `005_module_payments.sql` | Sí (**por aplicar**) | Activación de módulos mediante pago: columna `organization_modules.paid_until` (NULL = sin vencimiento, así que las empresas actuales no se bloquean) y tabla `module_orders` con restricciones, trigger que impide editar o borrar órdenes y RLS activado sin políticas (solo el servidor la usa). Idempotente y en una sola transacción. |

> ⚠ **No ejecutes `001_billing.sql` en producción.** Esa base ya tiene todo lo que contiene y un `CREATE TABLE`
> sobre tablas existentes fallaría o, peor, dejaría el esquema a medias. Sirve únicamente como referencia y para
> los tests.

Se asume que ya existen `organizations`, `organization_modules`, `products`, `stock_movements` y `auth.users`.

## Cómo se usan los tests con estos archivos

Los tests de integración leen **todos** los `*.sql` de esta carpeta, **ordenados por nombre**, y los aplican sobre una
base PGlite en memoria (con un esqueleto mínimo de las tablas que no están versionadas aquí). Por eso:

- Los archivos nuevos deben llevar un prefijo numérico creciente (`005_…`, `006_…`).
- Si cambia el esquema de `organizations`, `organization_modules`, `products`, `stock_movements`, `product_categories` o `auth.users`,
  hay que actualizar el esqueleto que arma cada `*.integration.test.ts`.

## Agregar un cambio de esquema

1. Escribe `NNN_descripcion.sql`: **idempotente** (`if not exists`, `create or replace`) y dentro de `begin; … commit;`.
2. Corre las pruebas de integración (`npm i --no-save @electric-sql/pglite && npm test`): fallan si el SQL es inválido.
3. Ejecútalo a mano en el SQL Editor de Supabase.
4. Refleja el cambio en `src/db/schema/` (Drizzle solo describe, no migra) y, si cambia lo que ve la base real,
   comprueba que `001_…` + los siguientes sigan reproduciendo el esquema de producción.
5. Anota aquí el archivo y si ya se aplicó.

## Lo que todavía no está versionado

El resto del esquema (organizaciones, miembros, módulos, invitaciones, perfiles, inventario, políticas **RLS** y los
triggers `add_org_owner` y `handle_new_user`) se creó desde el SQL Editor y **no está en esta carpeta**. Para
versionarlo hay que exportarlo desde Supabase (por ejemplo `pg_dump --schema-only` sobre el esquema `public`); no se
puede reconstruir con certeza solo desde el código.
