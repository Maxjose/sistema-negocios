# Estado técnico — Monii App

Actualizado el 9 de octubre de 2026. Este documento describe la implementación presente en el repositorio; no certifica el estado de producción ni la aplicación de migraciones en una base remota. Sustituye el plan inicial del MVP, cuyo alcance fue ampliado durante el desarrollo.

## 1. Alcance implementado

Varios propietarios pueden compartir un negocio y gestionar catálogo, inventario, ventas, clientes, cobros y reportes. El superadministrador administra negocios, usuarios, planes, funciones, mantenimiento, tasas y respaldos.

| Módulo | Implementación |
| --- | --- |
| Autenticación | Acceso privado, cambio inicial obligatorio, cambio de contraseña y revocación administrativa de sesiones |
| Equipo | Alta de vendedores por el propietario, permisos individuales, desactivación y atribución de ventas |
| Administración | Alta/edición de negocios y propietarios, estados, identidad, logos, planes y auditoría |
| Catálogo | Productos, categorías, métodos de pago, imágenes, importación CSV y orden de configuración |
| Precios | Precio fijo, incremento individual/global sobre costo y actualización de productos vinculados |
| Inventario | Stock actual, alertas, ajustes con motivo y productos por unidad o peso |
| Ventas | POS, SKU/escáner, descuentos, notas, pagos mixtos, crédito, comprobantes y anulación |
| Clientes y cobros | Clientes, cuentas por cobrar manuales o procedentes de crédito y abonos |
| Reportes | Indicadores, periodos, evolución, rankings, distribución de pagos y valor de inventario |
| Monedas | Equivalencias VES/COP desde USD, tasas automáticas/manuales y copia histórica |
| Interfaz/PWA | Responsive, navegación móvil/lateral, temas, colores, instalación y pantalla offline |
| Notificaciones | Avisos internos masivos/seleccionados, prioridades, borradores, vencimiento, revisiones y confirmación por negocio |
| Respaldos | Creación, descarga, importación, vista previa y restauración por negocio o plataforma |

No hay módulos de gastos, proveedores, compras, facturación fiscal o múltiples sucursales. Tampoco hay registro público ni ventas sin conexión. Los ajustes registrados no equivalen a un kardex completo de todos los movimientos.

## 2. Arquitectura y dependencias

Monolito modular:

```text
Navegador / PWA
      |
Next.js: Server Components, componentes cliente, Server Actions, Route Handlers
      |
Supabase: Auth, PostgreSQL, RLS, funciones RPC y Storage
```

- Next.js 16.2.11 con App Router, React 19.2.4 y TypeScript.
- Tailwind CSS 4 y componentes propios; no hay dependencias de Recharts o shadcn/ui.
- React Hook Form y Zod para formularios y validación.
- ZXing para escaneo, Lucide para iconos y Vitest/Testing Library para pruebas.
- Configuración de cron de Vercel para las tasas automáticas.

```text
src/
  app/
    (auth)/       acceso, contraseña, plan vencido y mantenimiento
    (owner)/      dashboard, catálogo, ventas, clientes, cobros y configuración
    admin/        negocios, propietarios, actividad y configuración global
    api/          respaldos administrativos y actualización de tasas
  components/     estructura visual, marca, UI y PWA
  features/
    auth/ admin/ catalog/ sales/ customers/ reports/ currency/ backups/ pricing/ settings/ notices/ updates/ team/
  lib/
    auth/         perfil actual y requisitos de rol
    supabase/     clientes de navegador, servidor, proxy y administración
    env.ts money.ts utils.ts
  proxy.ts        actualización de sesión y redirecciones iniciales
supabase/migrations/ esquema incremental, políticas, triggers y RPC
scripts/          verificaciones y herramientas administrativas
public/           marca, iconos, service worker y pantalla offline
```

Los módulos suelen agrupar `actions.ts`, `data.ts`, `types.ts` y componentes. Las consultas se ejecutan en servidor; algunas dependen de RLS para delimitar el negocio sin un filtro explícito `business_id`.

Antes de escribir código Next.js se deben leer las guías pertinentes de `node_modules/next/dist/docs/`, conforme a `AGENTS.md`. La convención actual es `proxy.ts`, no `middleware.ts`.

## 3. Roles y acceso

- `super_admin`: administración global, usuarios, configuración y respaldos.
- `owner`: operaciones de su negocio; varios propietarios pueden compartirlo.
- `seller`: registrar ventas y consultar las propias, sin costos, ganancias ni administración del negocio.

El proxy refresca las cookies de Supabase y realiza controles iniciales de autenticación. Layouts, consultas y acciones comprueban perfiles y roles. El acceso del propietario considera usuario/negocio activos, vencimiento del plan, mantenimiento y cambio inicial de contraseña. RLS aporta aislamiento en PostgreSQL; ocultar navegación no sustituye autorización.

Las operaciones privilegiadas usan la clave de servicio desde servidor. Las imágenes privadas se sirven mediante URLs firmadas. La API de respaldos exige superadministrador, contraseña inicial ya cambiada y mismo origen en las peticiones de modificación.

El propietario crea vendedores desde `/settings?tab=team`, con contraseña temporal
y cambio inicial obligatorio. Los permisos `profiles.can_discount` y `can_credit`
comienzan desactivados y se intersectan con las funciones del negocio. El servidor
deriva el negocio desde el propietario autenticado; el formulario no puede asignar
roles o negocios. Solo se elimina la cuenta Auth recién creada si falla su vinculación.

`current_business_id()` sigue reservado a propietarios. Los vendedores reciben
catálogo y ventas mediante RPC que enumeran campos seguros, sin acceso directo a
tablas con costos ni al porcentaje global. Las funciones de confirmación, incluidas
las versiones anteriores, comprueban permisos, cambio inicial, plan, mantenimiento
y sesión vigente. Desactivar un vendedor elimina sus sesiones; el JWT anterior no
recupera acceso al reactivar la cuenta. La configuración del vendedor se limita a
seguridad y actualizaciones. No hay roles personalizados, invitaciones por correo,
eliminación de vendedores ni cupos de usuarios por plan en esta entrega.

Las ventas ya almacenaban `created_by`. El historial y los comprobantes resuelven
el nombre actual del perfil; la exportación lo incluye y el propietario puede
filtrar por usuario. No se cambia la autoría histórica ni se crea una columna nueva
en ventas. Renombrar un perfil cambia el nombre presentado, no su identificador.

## 4. Configuración por negocio

La identidad incluye nombre, logo, moneda base, zona horaria y datos de contacto. El propietario puede escoger el acento y configurar categorías, métodos de pago y monedas equivalentes.

El administrador controla:

```text
use_stock                 allow_discounts
allow_sale_notes          enable_customers
enable_credits            enable_stock_adjustments
enable_multicurrency      enable_barcode_scanner
```

Los planes son `free`, `basic`, `premium` y `unlimited`. Al asignar uno distinto de `unlimited`, la acción administrativa establece 30 días de vigencia; `unlimited` no vence. Las funciones se configuran con indicadores propios; no se debe inferir una matriz de prestaciones solo por el nombre del plan. El mantenimiento es global y también se activa durante el bloqueo de una restauración.

## 5. Modelo de datos y convenciones

Las migraciones son la fuente de verdad de columnas, restricciones y permisos.

| Tablas | Finalidad |
| --- | --- |
| `businesses`, `profiles` | Negocios, identidad, configuración, planes y usuarios |
| `categories`, `payment_methods`, `products` | Catálogo, cobro e inventario |
| `sales`, `sale_items`, `sale_payments` | Venta, detalle histórico y pagos |
| `customers`, `receivables`, `receivable_payments` | Clientes, deudas y abonos |
| `inventory_adjustments` | Ajustes de stock con cantidades y motivo |
| `exchange_rates`, `business_currencies`, `sale_exchange_rates` | Tasas globales, configuración e historial |
| `audit_logs`, `platform_settings` | Auditoría y mantenimiento |
| `business_backups`, `backup_operation` | Metadatos de copias y bloqueo de restauración |

- Importes de ventas y precios en SQL con precisión decimal; PostgreSQL calcula los totales definitivos.
- Cantidades enteras: unidades para `sale_unit = 'unit'`, gramos para `sale_unit = 'weight'`.
- En productos por peso, costo y precio son por kilogramo; 1.000 gramos equivalen a 1 kg.
- La unidad de venta del producto es inmutable para conservar el significado del stock y las anulaciones.
- Fechas almacenadas con zona horaria y periodos presentados según el negocio.
- Ventas confirmadas sin edición: se anulan y se crean nuevamente para corregirlas.
- Detalles históricos conservan nombres, SKU, categoría, precios, costos y unidad de venta.
- Imágenes JPG, PNG y WebP, hasta 5 MB.

## 6. Operaciones críticas

### Venta al contado

La Server Action valida el formulario y llama a `confirm_sale_v3`, que añade cliente opcional al flujo de pagos mixtos de `confirm_sale_v2`, apoyado en `confirm_sale`. Se admiten hasta 100 productos y cinco pagos; los pagos deben sumar el total y los métodos no pueden repetirse.

En una transacción se comprueban usuario/negocio, productos y métodos; se bloquean productos, se calculan importes desde precios guardados, se asigna la secuencia por negocio, se crean detalles y se descuenta stock cuando `use_stock` está habilitado. Un fallo revierte toda la operación. El número se presenta con formato `V-000001`.

### Crédito, cobros y anulación

`confirm_credit_sale` requiere cliente y fecha de vencimiento, comprueba la función de créditos y crea la venta con su cuenta por cobrar. También pueden registrarse cuentas por cobrar manuales y abonos mediante `record_receivable_payment`.

`void_sale` requiere motivo y evita restaurar existencias dos veces. Respeta si el stock se aplicó originalmente. Un trigger gestiona la cuenta por cobrar asociada a una venta anulada. `adjust_product_stock` registra los ajustes de stock.

### Reportes y monedas

`business_report` agrega ventas completadas, costos, ganancias, productos, pagos e inventario. La migración de peso adapta las agregaciones. El módulo de periodos convierte los límites según la zona horaria.

Las equivalencias VES/COP dependen de la función habilitada y de una tasa efectiva disponible. La tasa puede ser manual o automática con ajuste y redondeo. Las tasas automáticas disponibles tienen moneda base USD; el trigger que copia tasas por venta también exige USD como moneda base.

VES utiliza BCV Today y un respaldo en jsDelivr; COP utiliza Datos Abiertos Colombia. El servicio conserva la tasa previa ante errores y marca variaciones superiores al 25 % para revisión. Puede avisar por Telegram al fallar o recuperarse. El cron diario se ejecuta a las 10:15 UTC y requiere `CRON_SECRET`; no utiliza `BCV_API_KEY`.

### Precios de productos

`businesses.global_markup_percent` guarda el incremento global sobre el costo;
`products.pricing_mode` distingue `fixed`, `individual` y `global`, y
`products.markup_percent` almacena únicamente el porcentaje individual.
Los porcentajes admiten 0–10.000 y hasta dos decimales. El precio final sigue
almacenado en `sale_price`, calculado en SQL como
`round(cost_price * (1 + porcentaje / 100), 2)` para productos por porcentaje.

La RPC `set_global_markup` valida propietario activo, negocio, contraseña inicial,
vigencia y mantenimiento. Una función privada modifica solo su porcentaje; un
trigger actualiza todos sus productos vinculados y registra auditoría en la misma
transacción. Los cambios de costo/modalidad también recalculan el precio.
Los bloqueos evitan confirmar precios desactualizados durante un cambio global;
si PostgreSQL detecta un conflicto de bloqueo, se revierte la transacción y se
solicita reintentar. Un desbordamiento también revierte la actualización completa.

La migración asigna precio fijo a los productos anteriores sin recalcularlos.
El CSV mantiene ese valor predeterminado. Las ventas continúan copiando sus
precios históricos. El porcentaje global queda inicialmente sin configurar.
Los respaldos del esquema inmediatamente anterior se adaptan a precio fijo y
porcentajes nulos, conservando sus importes; otras incompatibilidades de esquema
siguen rechazándose.

### Respaldos

El superadministrador puede respaldar un negocio o toda la plataforma. El JSON comprimido contiene tablas seleccionadas e imágenes, identidad de proyecto, versión, huella de esquema y comprobaciones de integridad.

La restauración exige confirmación, compatibilidad de proyecto/esquema/usuarios, bloqueo temporal de escrituras y copia de seguridad previa. Las imágenes se cargan con nombres nuevos antes de aplicar SQL; la restauración de datos es transaccional. No recrea contraseñas ni sesiones de Supabase Auth. Más detalles en [supabase/README.md](supabase/README.md).

Los vendedores existentes deben pertenecer al mismo negocio. La restauración
conserva su nombre, estado y permisos actuales, sin reactivar cuentas ni recuperar
autorizaciones antiguas; los vendedores que no figuran en la copia quedan inactivos.
La huella de esquema excluye únicamente los dos permisos nuevos del perfil, que no
se restauran. Así se mantienen compatibles las copias anteriores y el cliente
desplegado mientras se publica la interfaz de equipo.

## 7. PWA y experiencia de usuario

### Notificaciones internas

Administración en `/admin/notices`, `/admin/notices/new` y `/admin/notices/[id]`.
El administrador puede guardar borradores, publicar con vista previa, seleccionar
negocios o enviar a todos, corregir versiones y retirar avisos. El destinatario
Todos es dinámico: los negocios nuevos reciben los avisos generales vigentes.

El negocio accede desde Perfil → Notificaciones (`/notifications`), con contador
de pendientes en el perfil. Todas las lecturas requieren un diálogo de
confirmación; se registra una confirmación por negocio y versión, con fecha y
usuario del servidor. Las correcciones incrementan la versión sin borrar
confirmaciones anteriores; un intento de confirmar una versión desactualizada
se rechaza.

Prioridades informativa, importante (franja) y urgente (ventana fuera de
`/sales/new`). Posponer una urgente solo evita repetirla durante la sesión;
no confirma su lectura. Los vencidos permanecen en el historial sin alertas.
El vencimiento es al final del día de Caracas. Se consulta el resumen cada
60 segundos con la app visible y al recuperar foco, mediante `/api/notices`;
no se usan notificaciones push.

Tablas independientes `business_notices`, `notice_recipients` y `notice_receipts`,
con RLS, lectura autenticada y escrituras solo mediante RPC autorizadas.
Los avisos no se exportan ni restauran con los respaldos transaccionales y no
modifican su huella de compatibilidad. No se alteran productos ni ventas.

Barra lateral en escritorio y navegación inferior en móvil, temas claro/oscuro y acento por negocio. Hay manifiesto, iconos, registro del service worker y controles de actualización.

La barra superior ofrece Instalar a la izquierda del control de tema. Un proveedor
en el layout raíz conserva el evento nativo de instalación entre rutas y login;
cada evento se consume una sola vez. iOS/iPadOS reciben instrucciones en un
diálogo modal accesible. Chrome/Android usan el aviso nativo cuando está disponible
y, en caso contrario, instrucciones del menú. El control se oculta al abrir la
app en modo standalone o confirmar la instalación mediante `appinstalled`.

El service worker almacena iconos y recursos de `/_next/static/`. Las navegaciones consultan la red y muestran `offline.html` al fallar. No almacena operaciones de venta ni proporciona acceso offline a datos autenticados.

### Pendiente: animaciones, efectos y respuesta háptica

Solicitud registrada el 9 de octubre de 2026 para una futura mejora de la experiencia
de interacción. Esta tarea queda pendiente de implementación:

- [ ] Definir duraciones, curvas de movimiento y efectos consistentes para toda la interfaz.
- [ ] Añadir respuesta visual al pulsar botones y estados de carga, éxito y error.
- [ ] Mejorar transiciones de ventanas, menús, pestañas y bloques expandibles.
- [ ] Incorporar vibraciones breves en interacciones relevantes, cuando el dispositivo y el navegador lo permitan, con alternativa visual y opción de desactivarlas.
- [ ] Respetar la preferencia de movimiento reducido y verificar accesibilidad, rendimiento y comportamiento en escritorio, Android e iOS.

Revisar las animaciones existentes para mantener un comportamiento uniforme.
Los efectos deben acompañar las acciones sin retrasarlas ni interferir con los formularios.

## 8. Verificación y estado de entregas

`npm run check` encadena lint, TypeScript, Vitest y build. Las pruebas locales cubren utilidades monetarias, cantidades, monedas, periodos, escáner, POS por peso, marca y respaldos. Los scripts de integración verifican escenarios contra Supabase y necesitan `.env`; los comandos están en el README.

Los scripts SQL locales de peso, respaldos y precios usan PGlite en memoria,
declarado como dependencia de desarrollo. `npm run test:pricing` y
`npm run test:notices` ejecutan las verificaciones SQL de precios y avisos;
estos scripts no forman parte de `check`.

`npm run test:team` verifica roles y permisos en PGlite: aislamiento entre negocios,
ocultación de costos, ventas al contado/por peso/crédito, todas las versiones de
confirmación, revocación, sesiones antiguas, restricciones de acceso y restauración.
Usa usuarios y ventas sintéticos en memoria; no crea cuentas ni ventas remotas.

En la revisión del 9 de octubre de 2026:

- TypeScript, lint y build terminaron correctamente tras implementar equipo.
- Vitest pasó 67 pruebas en 20 suites, incluidas creación y permisos de vendedores, adaptación de respaldos, confirmaciones de avisos, selección masiva, revisiones y protección del registro de ventas, además de las rutas de instalación nativa y iOS/iPad. Los eventos de instalación y las acciones de equipo/avisos se simulan en estas pruebas; las reglas de datos se verifican con PGlite.
- Pasaron las verificaciones SQL locales de precios, productos por peso y respaldos.
- La migración de precios se aplicó al proyecto Supabase del entorno local. Los productos existentes permanecen en precio fijo y los totales históricos comprobados no cambiaron.
- Se comprobaron las subsecciones de Configuración en el navegador local. Las pruebas SQL con datos de prueba se ejecutaron en memoria.
- Las migraciones de notificaciones e índices se aplicaron al mismo Supabase. Sus pruebas SQL pasaron, la huella de respaldos se mantuvo y no se publicaron avisos de prueba a clientes. Se verificaron el menú del perfil y la bandeja local; el formulario administrativo se verificó mediante pruebas de componentes.
- Las migraciones de equipo se aplicaron al mismo Supabase. `test:team` pasó; las comprobaciones de filas completas antes/después confirmaron 199 productos, 690 ventas y cinco perfiles previos sin cambios en sus datos originales. La huella de respaldos permanece compatible. No se crearon vendedores de prueba en remoto.
- Se revisó Equipo con una sesión propietaria en el navegador local a 390 y 1.440 píxeles, sin desbordamiento horizontal. Se comprobaron cinco ventas históricas de la tienda de prueba, su filtro por autor y un comprobante; no se registraron ventas nuevas ni aparecieron errores de consola. El acceso real de una cuenta vendedora en navegador no se probó: sus permisos y operaciones se verificaron mediante pruebas SQL y de acciones.
- La versión pública 1.1.0 se publicó el 9 de octubre de 2026 en `https://www.moniiapp.com`, mediante el despliegue de producción `dpl_DTHVXYciW67Qw9LvF2zj69cUy3dX`. La compilación remota y TypeScript pasaron; Vercel confirmó Ready y el dominio respondió HTTP 200 en `/login`. Se desplegaron los archivos locales, sin crear commit ni push. Esta comprobación de disponibilidad no sustituye una prueba autenticada de vendedores en producción.

Las antiguas fases 0–5 ya no representan todo el alcance: dashboard/reportes, PWA, monedas, cobros, productos por peso y respaldos están implementados. La existencia de PWA y respaldos no permite declarar completada toda la antigua fase de lanzamiento.

El lanzamiento completo necesita evidencia del entorno de destino: migraciones aplicadas, pruebas de integración, revisión responsive/accesibilidad y recuperación verificada. Este documento no afirma que esas verificaciones de producción ya se realizaron. La documentación debe revisarse cuando cambien módulos, reglas, variables, rutas o migraciones.
