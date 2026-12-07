# Monii App

Aplicación web multiempresa para gestionar catálogo, inventario, ventas y ganancias de pequeños negocios. El acceso es privado: el superadministrador crea los negocios y las cuentas de sus propietarios.

## Estado actual

Documentación actualizada el 9 de octubre de 2026 a partir del código y las migraciones del repositorio. La implementación incluye:

- Administración de negocios, propietarios, planes, funciones habilitadas y auditoría.
- Cuentas de vendedores creadas por el propietario, permisos de descuento/crédito y ventas identificadas por usuario.
- Catálogo, categorías, métodos de pago, imágenes e importación de productos CSV.
- Precios fijos o calculados por incremento individual/global sobre el costo.
- Inventario configurable, ajustes con motivo y productos por unidad o peso.
- Punto de venta, lector de códigos mediante SKU, descuentos y notas configurables.
- Ventas al contado con hasta cinco pagos, ventas a crédito, historial, comprobantes y anulaciones.
- Clientes, cuentas por cobrar y registro de abonos.
- Dashboard y reportes por periodo, con métricas de ventas, ganancias e inventario.
- Equivalencias VES/COP, tasas automáticas o manuales y tasas históricas por venta.
- Temas claro/oscuro, colores por negocio, navegación responsive y PWA instalable.
- Notificaciones internas del administrador, envíos masivos o seleccionados, vencimiento y confirmación de lectura por negocio.
- Mantenimiento y respaldos manuales por negocio o de plataforma, con importación y restauración.

La existencia de estas funciones en el código no certifica su despliegue ni que las migraciones estén aplicadas en un proyecto Supabase concreto. Consulta [PLAN_TECNICO.md](PLAN_TECNICO.md) para arquitectura, reglas y límites de verificación.

## Tecnología y requisitos

- Node.js 24 y npm.
- Next.js 16.2.11, React 19.2.4, TypeScript y Tailwind CSS 4.
- Supabase: PostgreSQL, Auth, Storage y políticas RLS.
- React Hook Form, Zod, Lucide y ZXing para formularios, iconos y escaneo.
- Vitest y Testing Library para pruebas locales.

Antes de modificar código Next.js, consulta las guías pertinentes de la versión instalada en `node_modules/next/dist/docs/`, como establece `AGENTS.md`.

## Desarrollo local

1. Instala las dependencias con `npm ci`.
2. Copia `.env.example` como `.env.local` y completa las variables de Supabase.
3. Aplica las migraciones siguiendo [supabase/README.md](supabase/README.md).
4. Inicia el entorno con `npm run dev`.

La aplicación estará disponible normalmente en `http://localhost:3000`. `SUPABASE_SERVICE_ROLE_KEY` es exclusiva del servidor; nunca debe llevar el prefijo `NEXT_PUBLIC_`.

## Verificación

```text
npm run lint
npm run typecheck
npm run test
npm run build
```

`npm run check` ejecuta esas cuatro comprobaciones. Los scripts administrativos y de integración usan `node --env-file=.env`: necesitan `.env`, no solo `.env.local`. Usa un proyecto de pruebas para verificaciones que crean o modifican datos.

| Comando | Cobertura |
| --- | --- |
| `npm run test:rls` | Aislamiento entre negocios |
| `npm run test:sales` | Ventas, stock y anulaciones |
| `npm run test:reports` | Reportes |
| `npm run test:security` | Acceso y auditoría |
| `npm run test:features` | Funciones configurables |
| `npm run test:sessions` | Revocación de sesiones |
| `npm run test:payments` | Pagos mixtos |
| `npm run test:accent` | Colores por negocio |
| `npm run test:plans` | Planes y vencimiento |
| `npm run test:maintenance` | Mantenimiento |
| `npm run test:receivables` | Cuentas por cobrar y ajustes |
| `npm run test:currency` | Varias monedas |
| `npm run test:pricing` | Reglas de precios, aislamiento, historial y restauración en SQL local |
| `npm run test:notices` | Destinatarios, revisiones, lecturas, permisos y respaldos en SQL local |
| `npm run test:team` | Roles, aislamiento, ventas de vendedores, revocación y restauración en SQL local |

También existen `scripts/verify-weighted-products-local.mjs` y `scripts/verify-backups-local.mjs`, que prueban SQL en PGlite en memoria. No tienen alias en `package.json`; pueden ejecutarse con Node tras `npm ci`. PGlite está declarado como dependencia de desarrollo.

## Rutas principales

| Área | Rutas |
| --- | --- |
| Acceso | `/login`, `/change-password`, `/plan-expired`, `/maintenance` |
| Propietario | `/dashboard`, `/products`, `/products/new`, `/products/[id]` |
| Ventas | `/sales/new`, `/sales`, `/sales/[id]` |
| Clientes y cobros | `/customers`, `/receivables`, `/receivables/[id]` |
| Reportes y configuración | `/reports`, `/settings` |
| Notificaciones | `/notifications`, `/admin/notices`, `/admin/notices/new`, `/admin/notices/[id]` |
| Administración | `/admin`, `/admin/businesses`, `/admin/users`, `/admin/activity`, `/admin/settings` |

Los negocios y usuarios tienen rutas administrativas de creación y detalle. Los respaldos globales están en `/admin/settings`; los de cada negocio, en su detalle administrativo, pestaña Respaldos. Clientes y cobros dependen de las funciones habilitadas.

La configuración del propietario se organiza en submenús: General en `/settings`,
Equipo en `/settings?tab=team`, Seguridad en `/settings?tab=security`, Precios en `/settings?tab=pricing`, Actualizaciones en `/settings?tab=updates` y Monedas en `/settings?tab=currencies`, cuando multimoneda está
habilitada. Las pestañas cambian en el navegador sin una nueva navegación al
servidor y mantienen los formularios montados. En móvil, aparecen en una sola fila
deslizable, con degradados que indican opciones fuera de vista y desplazamiento
suave para mantener visible la pestaña seleccionada; se respeta la preferencia de
movimiento reducido. Los bloques de monedas se expanden al activarlos y se contraen al
desactivarlos; los cambios se confirman con Guardar moneda.

Actualizaciones contiene el botón para renovar la aplicación y un historial público
de versiones con funciones nuevas y reparaciones importantes para los negocios.
Los cambios exclusivos del panel de administración no se incluyen ni incrementan
la versión pública. El registro comienza
en 1.0.0 y se mantiene siguiendo [la guía de versiones](docs/RELEASES.md), sin cambios
en la base de datos ni entradas para retoques visuales menores.

La actividad del panel de administración muestra fechas y horas en
`America/Caracas` (Venezuela, UTC−4), independientemente de la zona del servidor.
Los filtros Desde/Hasta usan días completos en esa misma zona; los registros
originales siguen guardados como instantes `timestamptz` en la base de datos.

## Precios de productos

En Configuración → Precios, el propietario define el incremento global sobre el
costo. Un costo de 10 con 30 % produce un precio de venta de 13. Se permiten
porcentajes de 0 a 10.000, con hasta dos decimales.

Al crear o editar un producto puede elegir precio fijo, porcentaje individual o
porcentaje global. Cambiar el global actualiza todos los productos vinculados,
incluidos los inactivos; cambiar el costo recalcula los productos por porcentaje.
Los productos por peso usan costo y precio por kilogramo. El cálculo definitivo
se realiza en SQL y se redondea a dos decimales.

Los productos anteriores y los importados con el CSV actual usan precio fijo.
Las ventas históricas conservan sus precios. El porcentaje global comienza sin
configurar y no puede seleccionarse en el formulario hasta guardarlo.

## Primer administrador

`npm run admin:create` crea o sincroniza el primer `super_admin` utilizando `INITIAL_ADMIN_EMAIL`, `INITIAL_ADMIN_NAME` e `INITIAL_ADMIN_PASSWORD` desde `.env`. Elimina la contraseña temporal tras crear y comprobar la cuenta.

## Equipo y atribución de ventas

En Configuración → Equipo, el propietario crea vendedores con nombre, correo y
contraseña temporal de al menos 12 caracteres. Comparte esas credenciales por su
cuenta: no se envían invitaciones por correo. El primer acceso exige cambiar la
contraseña. Las cuentas existentes de propietarios mantienen su rol y acceso.

Un vendedor puede registrar ventas y consultar únicamente las que realizó. No
recibe costos, ganancias, porcentajes de precios ni configuración del negocio.
El propietario autoriza descuentos y crédito individualmente; también debe estar
habilitada la función correspondiente en el negocio. El vendedor no anula ventas
ni administra clientes o cobros; puede seleccionar clientes existentes en el POS
cuando la función está habilitada. Su sección Mi cuenta incluye seguridad y
actualizaciones.

El historial, el comprobante y el CSV muestran quién realizó cada venta. El dueño
puede filtrar por integrante del equipo. Se utiliza `sales.created_by`, que ya
existía: no se reescriben las ventas anteriores. El nombre mostrado es el nombre
actual del perfil. Desactivar un vendedor revoca sus sesiones y conserva su
historial; reactivarlo exige iniciar sesión de nuevo. Esta primera versión incluye
los roles Propietario y Vendedor, sin roles personalizados ni cupos por plan.

Las dos migraciones de equipo se aplicaron al Supabase del proyecto el 9 de
octubre de 2026. Se verificó que los datos de 199 productos, 690 ventas y los cinco
perfiles anteriores permanecieron intactos, salvo las columnas nuevas de permisos.
La versión 1.1.0 se desplegó en `https://www.moniiapp.com` el 9 de octubre de 2026.
Vercel confirmó estado Ready y el inicio de sesión respondió HTTP 200.

## Tasas de cambio

El código consulta VES mediante BCV Today (`bcv.today`), con respaldo de su JSON en jsDelivr, y COP mediante Datos Abiertos Colombia. No utiliza `BCV_API_KEY`. Los negocios pueden configurar tasas manuales, ajustes porcentuales y redondeo. Las tasas automáticas disponibles tienen USD como moneda base; la copia histórica de tasas por venta también requiere esa moneda base.

`vercel.json` programa `/api/exchange-rates/refresh` diariamente a las 10:15 UTC (06:15 en Caracas). Configura `CRON_SECRET`; el endpoint exige `Authorization: Bearer <CRON_SECRET>`. Las alertas opcionales de error y recuperación utilizan `TELEGRAM_BOT_TOKEN` y `TELEGRAM_CHAT_ID`.

## Notificaciones internas

El administrador administra avisos en `/admin/notices`: crea borradores, revisa
una vista previa y publica para todos los negocios o destinatarios seleccionados.
La opción Todos incluye negocios nuevos mientras el aviso siga vigente.
Puede corregir un aviso publicado o retirarlo conservando su historial.

El propietario accede mediante Perfil → Notificaciones, debajo de Configuración,
en `/notifications`. Un contador en el perfil indica las lecturas pendientes.
Cada aviso muestra título y mensaje completo; Marcar como leída abre una
confirmación explícita. La fecha y el usuario se registran en servidor, una vez
por negocio y versión. Las correcciones publicadas requieren nueva confirmación.

Las prioridades son informativa (bandeja), importante (también franja visible) y
urgente (también ventana al entrar). La ventana urgente puede posponerse durante
la sesión y no interrumpe `/sales/new`. Los avisos vencidos siguen en el historial
sin contar como pendientes. El vencimiento se interpreta al final del día en Caracas.

Mientras la app está visible, el resumen se consulta cada 60 segundos y al
recuperar el foco; la bandeja también ofrece Actualizar. Esta versión no utiliza
push y necesita conexión y acceso habilitado al negocio.

Los avisos y sus lecturas son datos de comunicación de la plataforma y no forman
parte del archivo de respaldo transaccional de negocios. Restaurar un negocio
no retrocede sus notificaciones ni confirmaciones. Su esquema no cambia la
huella de compatibilidad de esos respaldos.

## PWA y respaldos

La PWA almacena recursos estáticos y ofrece una pantalla sin conexión. Ventas y consultas autenticadas requieren conexión; no existe una cola de ventas offline. `npm run pwa:icons` genera los iconos.

El botón Instalar de la barra superior abre el aviso nativo de Chrome/Android
cuando el navegador entrega `beforeinstallprompt`. En iPhone/iPad muestra una
guía breve para Safari → Compartir → Añadir a pantalla de inicio. Si el aviso
nativo no está disponible, ofrece instrucciones del menú del navegador. El
botón se oculta en modo standalone y al recibir `appinstalled`.

Los respaldos incluyen datos de aplicación e imágenes referenciadas, se guardan en el bucket privado `platform-backups` y solo los gestiona el superadministrador. No sustituyen un respaldo completo de Supabase Auth: la restauración requiere usuarios existentes compatibles. Consulta [supabase/README.md](supabase/README.md).
