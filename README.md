# NexusOne — ERP multiempresa

Aplicación web de NexusOne: un ERP donde cada usuario puede gestionar una o varias empresas, cada una con sus
miembros, roles, módulos habilitados y datos aislados. Hoy incluye **facturación (con notas de crédito), clientes,
inventario, reportes con exportación a PDF/Excel y un panel de inicio con datos reales**. Los módulos se
activan por pago, por empresa (ver *Activación de módulos*).

## Stack

- **Next.js 16** (App Router, Server Components, Server Actions) · **React 19** · **TypeScript**
- **Tailwind CSS 3** + **shadcn/ui** (Radix) · `react-hook-form` + **Zod 4**
- **Supabase** (Auth + PostgreSQL) y **Drizzle ORM** (solo para consultar y tipar; no gestiona migraciones)
- `recharts` (gráficos), `exceljs` (exportación a Excel, solo servidor)
- **Vitest** + Testing Library (jsdom) · PGlite para pruebas de integración contra Postgres real

## Puesta en marcha

```bash
npm install
cp .env.example .env.local   # y completar los valores (ver abajo)
npm run dev                  # http://localhost:3000
```

### Variables de entorno

| Variable | Dónde se usa | Notas |
|---|---|---|
| `DATABASE_URL` | Solo servidor (Drizzle) | Usar el **pooler** de Supabase (puerto 6543); la conexión directa puede fallar por IPv6 |
| `DB_POOL_MAX` | Solo servidor | Conexiones por instancia de la app. Por defecto 10; en hosting serverless usa 3 a 5 |
| `PERF_LOG` | Solo servidor | `1` escribe en consola los tiempos medidos con `timed()` (`src/lib/timing.ts`). Opcional |
| `NEXT_PUBLIC_SUPABASE_URL` | Cliente y servidor | |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Cliente y servidor | Clave pública (publishable); nunca la `service_role` |
| `NEXT_PUBLIC_SITE_URL` | Redirecciones de auth | Por defecto `http://localhost:3000` |
| `APP_NAME` | Título de las páginas | |
| `NEXT_PUBLIC_CONTACT_EMAIL` | Landing: correo para pedir un módulo a medida | Opcional. Vacío = el botón lleva a crear cuenta en vez de abrir el correo |
| `PAYMENT_PROVIDER` | Pasarela de pago | `fake` (por defecto, **solo en desarrollo**: no cobra nada). En producción, sin una pasarela real configurada, el pago en línea queda apagado |

### Scripts

```bash
npm run dev          # desarrollo
npm run build        # compilación de producción
npm run start        # servir la compilación
npm run lint         # eslint
npm test             # suite completa (vitest run)
npm run test:unit    # sin las pruebas de integración (PGlite)
npm run test:integration  # solo las de integración (necesita PGlite, ver Pruebas)
npm run perf:bundle  # JS del cliente por ruta (después de build); --budget=160 falla si alguna lo supera
npm run test:watch   # vitest en modo observación
```

> **No uses `npm run db:push` ni `db:migrate`.** El esquema de la base vive en Supabase y se cambia con SQL escrito
> a mano (ver [`db/sql/README.md`](db/sql/README.md)). Drizzle solo describe lo que ya existe.

## Base de datos

El esquema se administra directamente en Supabase y los cambios se versionan como SQL en `db/sql/`, que se ejecuta
a mano en el SQL Editor. Léelo antes de tocar la base: ahí se explica qué archivos van a producción y cuáles existen
solo para los tests.

## Arquitectura

Organización **por features (dominio)**. Las rutas en `app/` solo componen features; la lógica vive en `src/`.

```
app/                              Rutas (App Router), sin lógica propia
├── auth/                          login, registro, recuperar contraseña
├── invitacion/[token]/            aceptar una invitación por enlace
├── page.tsx                       landing pública del producto (`/`)
├── nueva-empresa/                 crear empresas adicionales
└── dashboard/[slug]/              Todo cuelga de la empresa (slug en la URL)
    ├── layout.tsx                  Sesión, permisos, empresas, avisos → monta el shell
    ├── page.tsx                    Panel de inicio
    ├── pos/{facturacion,clientes,inventario}/
    ├── finanzas/reportes/          (+ exportar/route.ts: descarga .xlsx)
    └── configuracion/{empresa,facturacion,usuarios}/

src/
├── features/<dominio>/            agenda · auth · billing · customers · inventory · notifications · subscriptions ·
│   ├── action/                      organization · profile · reports · dashboard
│   ├── components/
│   ├── schemas/                   Zod: lo que entra
│   ├── services/                  *Service (reglas, permisos) y *Repository (Drizzle)
│   ├── types/
│   └── utils/                     Lógica pura y testeable
├── shared/                        UI y utilidades compartidas (shadcn/ui, data-table genérica, navegación)
├── config/navigation.ts           Única fuente de verdad de la navegación (sidebar, navbar, ⌘K, breadcrumbs)
├── db/                            Cliente Drizzle, esquema y relaciones
├── lib/                           router-adapter, table-query (estado de tablas en la URL), supabase, utils
└── types/navigation.ts            Tipos de navegación y la lista de permisos
```

### Capas (respetarlas)

```
Server Action  →  Service  →  Repository
```

- **Action** (`'use server'`): valida con Zod, obtiene el usuario de la sesión, llama al service, refresca rutas
  y devuelve `{ error, success }` sin filtrar detalles internos.
- **Service**: autoriza (`accessService.authorize(userId, organizationId, permiso)`) y aplica las reglas de negocio.
  Vuelve a validar con el mismo schema que la acción.
- **Repository**: único lugar con Drizzle. `organizationId` es **siempre** el primer parámetro y filtra toda consulta.
- Los módulos de servidor importan `server-only`: si algún componente de cliente los importa por error, el build falla.

### Multiempresa y permisos

- La empresa sale del **slug de la URL validado contra la membresía** (`getCurrentAccess(slug)`), nunca del cliente.
- Roles: `owner`, `admin`, `member`. Permisos efectivos = **permisos del rol ∩ módulos activos** de esa empresa
  (`src/features/organization/permissions.ts`).
- El aislamiento entre empresas se refuerza con RLS en Supabase y con claves foráneas compuestas
  `(organization_id, id)`.

### Dinero, stock y fechas

- Todo el cálculo de montos usa **enteros** (BigInt; unidades mínimas de la moneda), con redondeo por línea.
  El precio y el impuesto **siempre se leen de la base**, nunca del navegador.
- Los documentos emitidos son **inmutables** (lo exigen triggers en la base); se corrigen con notas de crédito.
- Fechas y números se formatean con la **zona horaria, idioma y moneda de la empresa**, no los del servidor.
- Son documentos **internos**, no tributarios electrónicos (sin integración con el SII).

### Agenda (módulo Gestión)

Citas de una empresa (`src/features/agenda/`), con **profesionales opcionales**: sin ninguno hay una sola agenda; con
profesionales (una peluquería, una consulta con varios médicos) cada cita pertenece a uno y la agenda se filtra por él.
- La hora se guarda como **instante** (`timestamptz`) y se interpreta en la **zona horaria de la empresa**
  (`zonedTime.ts`): una hora que no existe por el cambio de hora se corre hacia adelante, y una que se repite vale la primera vez.
- Una cita que **se cruza** con otra pendiente del mismo profesional no se guarda hasta confirmarlo (`allowOverlap`):
  se avisa, no se bloquea (sobrecupo, dos sillas). Una cancelada libera el horario.
- Estados: pendiente, atendida, cancelada, no asistió. No se atiende una cita futura; una cerrada se reabre antes de editarla.
- Permisos `gestion.agenda.read` / `gestion.agenda.write`; con el módulo Gestión en solo lectura se ve pero no se modifica.
- Los profesionales se archivan (no se borran) para conservar el historial.
- **Pantalla** (`/dashboard/<slug>/gestion/agenda`): vista del **día** (lista) y de la **semana** (una sección por día, en 1, 2 o 4
  columnas según el ancho), navegación entre días o semanas, filtro por profesional y la URL guarda el estado
  (`?vista=semana&fecha=2026-11-28&profesional=<id>|sin`), así que se puede compartir y funciona con el botón "atrás".
  La cita nueva parte con la próxima media hora si es hoy, o las 09:00 si es otro día.
- La interfaz solo ofrece cambios de estado que el servidor aceptaría (misma regla, `checkStatusChange`), y selecciona
  cliente (buscador de Clientes) solo si la persona puede ver Clientes; si no, escribe el nombre.
- Para decidir más adelante: arrastrar y soltar citas (FullCalendar u otro) se podría sumar como una vista más sin tocar el
  servicio ni la base de datos.

### Landing (`/`)

Página pública del producto (`src/features/landing/`). Su idea es la adaptabilidad: un selector de negocio que rearma el
menú y resalta lo "A medida" (lo que habría que construir). Los textos y los módulos que declara disponibles están
protegidos por tests contra `config/navigation.ts`: si un módulo figura "Pronto", la landing no puede ofrecerlo.
Nombre y eslogan viven en `src/config/site.ts` (el nombre es provisional).

### Activación de módulos por pago

Se vende por **grupo de módulos** (POS, Gestión, Finanzas), con pago mensual **por empresa**; el catálogo y los
precios viven en `src/features/subscriptions/catalog.ts` (⚠ hoy son valores provisionales). Cada módulo de cada
empresa tiene un `paid_until`; el estado se calcula con la fecha, sin procesos programados:

- antes del vencimiento → **activo**; durante `GRACE_DAYS` (5) después → **gracia** (funciona completo, con aviso);
  pasada la gracia → **solo lectura** (permisos `.read`: se ve y se exporta, no se crea ni se anula).
- `paid_until` nulo = sin vencimiento (empresas anteriores al cobro).
- El total lo calcula **siempre el servidor** (`buildQuote`); las órdenes (`module_orders`) guardan una foto de lo
  cobrado y no se pueden editar ni borrar. La pasarela se conectará detrás de una interfaz, con confirmación idempotente.

- **Permisos con vigencia:** `AccessService` y `getCurrentAccess` calculan los permisos con el estado de cada módulo
  (`resolvePermissionsWithAccess`): activo o en gracia → completos; solo lectura → solo `.read`; sin contratar → ninguno.
  El panel y la configuración siempre quedan disponibles, para poder entrar a contratar.
- **Empresas nuevas** nacen sin módulos (o con prueba gratis si `TRIAL_DAYS` > 0) y los contratan desde
  *Configuración → Suscripción* (`/configuracion/suscripcion`, permiso `config.suscripcion.read`: propietario y
  administradores la ven; solo el propietario contrata).
- **Banner:** un aviso sobre el contenido cuando un módulo está en gracia, en solo lectura, por vencer (7 días) o
  cuando la empresa aún no tiene módulos activos (`buildSubscriptionAlerts`).
- `organization_modules` no tiene restricción única `(organization_id, module_key)`: el cálculo de vigencia tolera filas
  repetidas (gana la más favorable) y el pago no debe depender de esa restricción.

### Pago en línea

Flujo: la persona marca módulos y período → `startCheckoutAction` (solo el propietario) crea una **orden** con el total
calculado en el servidor → se la envía a la página de pago del proveedor → el proveedor avisa → `PaymentService.confirm`
activa los módulos y extiende `paid_until`.

- **La pasarela es un adaptador** (`PaymentProvider`, en `src/features/subscriptions/payments/`): crear el cobro y verificar
  y traducir el aviso. Para conectar una real (Flow, Webpay, Mercado Pago…) se escribe su adaptador y se registra en
  `providers.ts`; el aviso llega a `POST /api/pagos/<proveedor>`.
- **Confirmación idempotente y atómica** (`ModuleOrderRepository.settle`): una transacción con la orden bloqueada
  (`FOR UPDATE`). Solo se activa si el proveedor, la referencia, el monto y la moneda coinciden **exactamente** con la
  orden; repetir un aviso no suma tiempo dos veces; un rechazo tardío no deshace un pago; un pago aprobado de una orden ya
  cerrada no activa nada y queda en el registro para revisión. Si algo falla a mitad, no queda nada a medias.
- **Proveedor simulado (desarrollo):** `/pago/simulado/<orden>` permite aprobar o rechazar. Nunca se activa en
  producción, ni pidiéndolo (`resolvePaymentProvider`), y su ruta de aviso responde 404.
- Un módulo **sin vencimiento no se cobra** ni se vuelve temporal por pagar.
- Las devoluciones de dinero (reembolsos) no están implementadas: se gestionan en la pasarela y fuera del sistema.
- PGlite no prueba la carrera real entre dos avisos simultáneos (`FOR UPDATE`): se comprueba a mano con dos sesiones.

### Avisos (campana de notificaciones)

Los avisos **no se guardan**: se derivan del estado actual (facturas vencidas, facturas que vencen en los próximos
3 días y productos con stock bajo), así que desaparecen solos al resolver el problema. Se calculan en el layout del
dashboard; las acciones que cambian cobros o stock llaman a `revalidateShell()` (`src/lib/revalidate-shell.ts`)
para refrescarlos sin recargar.

## Pruebas

```bash
npm test                                   # unitarias, de componentes y (si hay PGlite) de integración
npm i --no-save @electric-sql/pglite       # activa las pruebas de integración contra Postgres real
```

- Los tests viven junto al código en `src/**/*.test.{ts,tsx}` (un test dentro de `app/` **no** corre).
- Las pruebas de integración (`*.integration.test.ts`) aplican `db/sql/*.sql` sobre PGlite y se **saltan solas** si
  PGlite no está instalado. PGlite usa una sola conexión: **no prueba carreras ni `FOR UPDATE`**; eso se comprueba
  a mano con dos sesiones de Supabase.
- Para lógica de dinero, stock o fechas conviene además probar con varias zonas horarias y romper el código a
  propósito para confirmar que los tests fallan.

## Estilo

- `src/features/**`: sin punto y coma y comillas simples. `src/db/schema/**`: con punto y coma y comillas dobles.
- Textos de usuario y comentarios en español.
- Accesibilidad: etiqueta antes del valor, `role="alert"`/`role="status"`, nada que dependa solo del color.

## Cómo agregar un módulo nuevo

1. Crear `src/features/<dominio>/` con `action/`, `services/` (service + repository), `schemas/`, `components/`.
2. Si hay tablas nuevas: escribir el SQL en `db/sql/` (con RLS) y describirlas en `src/db/schema/`.
3. Declarar los permisos en `src/types/navigation.ts` y asignarlos a los roles en
   `src/features/organization/permissions.ts`.
4. Agregar la entrada en `src/config/navigation.ts` (sidebar, navbar, breadcrumbs y ⌘K se derivan de ahí).
5. Crear la ruta en `app/dashboard/[slug]/<modulo>/page.tsx`, que solo compone la feature.
6. Escribir los tests junto al código (y de integración si toca dinero, stock o fechas).
7. Repasar [`docs/RENDIMIENTO.md`](docs/RENDIMIENTO.md) (acceso cacheado, índices, streaming, peso del cliente) y correr
   `npm run build && npm run perf:bundle -- --budget=160` antes de dar el módulo por terminado.
