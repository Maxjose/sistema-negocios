# Base de datos Supabase

Actualizado el 9 de octubre de 2026. Las migraciones de `migrations/` son la fuente de verdad del esquema y se aplican en orden ascendente de nombre. Se verificó la aplicación de las migraciones de precios, notificaciones y equipo en el proyecto del entorno local; no se certificó el historial completo de los demás entornos.

## Aplicación y evolución

Si no hay Supabase CLI enlazado, ejecuta cada migración pendiente una sola vez desde el editor SQL del proyecto, en orden. No ejecutes fragmentos ni repitas una ya aplicada. Conserva un registro de las aplicadas. Los cambios futuros deben quedar en nuevas migraciones; no edites las históricas para cambiar una base existente.

El esquema acumulado incluye:

- Negocios, perfiles, categorías, métodos de pago, productos y auditoría.
- Ventas/anulaciones transaccionales, pagos mixtos y reportes.
- Auditoría de accesos, cambio de contraseña y revocación de sesiones.
- Funciones por negocio, colores, planes y mantenimiento global.
- Clientes, cuentas por cobrar, abonos y ajustes de inventario.
- Ventas a crédito y cliente opcional en ventas al contado.
- Tasas globales, monedas por negocio y tasas históricas de venta.
- Habilitación del lector de códigos.
- Productos por peso y adaptación de ventas, crédito y reportes.
- Precios fijos, porcentajes individuales/globales sobre costo y recálculo transaccional.
- Respaldos, exportación/restauración y bloqueo temporal de escrituras.
- Avisos internos por negocio, publicación masiva, revisiones y confirmación de lectura.
- Rol vendedor, permisos individuales y lecturas seguras del catálogo y ventas propias.

Las migraciones más recientes son `20261009193527_business_seller_role.sql` y
`20261009193559_business_team_permissions.sql`, posteriores a precios y avisos.
Se aplicaron al proyecto `kwypootzetzmnuweknva` el 9 de octubre de 2026.
La primera añade el valor del enum y debe confirmarse antes de la segunda; no
combines ambas en una única transacción. Los datos originales de 199 productos,
690 ventas y cinco perfiles se comprobaron antes y después sin diferencias.
Otros entornos deben verificar su historial antes de aplicarlas.

## Equipo del negocio

`profiles.role` admite `seller`; su `business_id` es obligatorio, como para
propietarios. `can_discount` y `can_credit` son booleanos no nulos, con valor
inicial falso. Los propietarios anteriores mantienen su rol y permisos.
`sales.created_by` ya existía y sigue guardando el usuario autenticado.

`current_business_id()` solo devuelve negocio para propietarios. El vendedor no
lee directamente productos, ventas ni partidas con costos; usa `seller_pos_data`,
`seller_sales` y `seller_business_context`, que devuelven campos permitidos. Solo
recibe sus ventas. Los permisos de descuentos/crédito, acceso inicial, plan,
mantenimiento y sesión se validan también en todas las RPC de confirmación.
Puede leer imágenes de su negocio, sin escribir en Storage.

Los propietarios consultan perfiles de su propio equipo y actualizan vendedores
mediante `update_team_member`. Desactivar elimina sesiones de Auth; se valida su
vigencia en base de datos para que un JWT antiguo no recupere acceso tras reactivar.
El alta utiliza `register_team_member`, exclusiva de `service_role`, después de
crear la cuenta desde el servidor y comprobar al propietario. Las nuevas RPC de
cliente son SECURITY INVOKER y delegan en funciones privadas autorizadas. Se
añadieron índices para el equipo por negocio/rol y las ventas por negocio/autor/fecha.

`npm run test:team` prueba ventas y permisos con datos sintéticos en PGlite, sin
crear usuarios ni modificar transacciones en el proyecto remoto.

## Notificaciones internas

`business_notices` guarda contenido, prioridad, audiencia, estado, vencimiento y
versión; `notice_recipients` delimita los envíos seleccionados; `notice_receipts`
registra fecha y propietario que confirmó cada versión por negocio. La audiencia
Todos no se materializa en filas: también abarca nuevos negocios con acceso.

RLS limita la lectura al administrador o al negocio destinatario. Los roles
anónimos no tienen permisos y los propietarios no escriben directamente en las
tablas. Las RPC públicas usan SECURITY INVOKER y delegan las operaciones
autorizadas a funciones privadas: guardar/publicar, retirar y confirmar.
Se validan rol, negocio activo, acceso, destinatarios, revisión y vigencia.
Editar una publicación crea una versión nueva; las lecturas anteriores permanecen.

Estas tablas de comunicación no forman parte de los respaldos transaccionales
de negocios. No modifican `backup_schema_fingerprint()` y no se retroceden al
restaurar un negocio. `npm run test:notices` prueba estas reglas en PGlite sin
enviar avisos a negocios reales.

## Acceso y almacenamiento

Las tablas tienen RLS y políticas o permisos según su finalidad. El acceso del propietario se delimita por negocio mediante funciones auxiliares y políticas; las RPC privilegiadas realizan sus propias comprobaciones. Las tablas internas de restauración no ofrecen acceso directo al propietario.

- `business-assets`: bucket privado para logos y fotos por negocio; la aplicación genera URLs firmadas para lectura. JPG, PNG y WebP, hasta 5 MB.
- `platform-backups`: bucket privado para gzip, hasta 50 MB. El servidor opera con la clave de servicio y entrega URLs temporales de carga/descarga tras autorizar al superadministrador.

`SUPABASE_SERVICE_ROLE_KEY` permanece en servidor; nunca debe exponerse con el prefijo `NEXT_PUBLIC_`.

## Cantidades, ventas y tasas

`products.sale_unit` y `sale_items.sale_unit` distinguen `unit` y `weight`. Las cantidades son enteras: unidades o gramos. En productos por peso, precios y costos son por kilogramo. No se permite cambiar la unidad de venta de un producto existente.

El flujo al contado utiliza `confirm_sale_v3` → `confirm_sale_v2` → `confirm_sale`; el crédito utiliza `confirm_credit_sale`. Las funciones calculan totales desde precios guardados y bloquean productos para gestionar stock. `void_sale` anula y restaura una sola vez el stock aplicado.

`sale_items`, `sale_payments` y `sale_exchange_rates` conservan información histórica. Actualizar tasas globales no reescribe las tasas de ventas anteriores.

## Precios de productos

`businesses.global_markup_percent` empieza nulo. `products.pricing_mode` empieza
en `fixed`, preservando los precios anteriores; `markup_percent` solo admite un
valor para la modalidad `individual`. La modalidad `global` requiere un
porcentaje configurado. Se admiten porcentajes de 0 a 10.000 con dos decimales.

Triggers calculan `sale_price` desde costo y porcentaje, y recalculan los
productos vinculados cuando cambia el global. La RPC `set_global_markup`
autoriza al propietario y aplica porcentaje, precios y auditoría en una misma
transacción. Las funciones privilegiadas de precios están en `private`;
la RPC pública es `SECURITY INVOKER`. No se da permiso de actualización general
sobre negocios al propietario. Las ventas siguen copiando `sale_price`.

## Respaldos y restauración

Los respaldos de aplicación incluyen datos de negocio e imágenes referenciadas. Los globales incluyen además tasas globales y configuración de plataforma. Los registros de respaldos y el bloqueo operativo no forman parte de los datos restaurables.

No son una copia completa de Supabase: no recrean usuarios de Auth, contraseñas, sesiones ni todos los archivos de almacenamiento. Se requiere el mismo proyecto, esquema compatible y usuarios existentes con roles y asignaciones compatibles.

La migración de precios registra las huellas del esquema anterior y nuevo en
`private.pricing_backup_schema`. El servidor puede adaptar las copias del esquema
inmediatamente anterior añadiendo modo fijo y porcentajes nulos, sin cambiar sus
precios. El archivo original no se modifica y su integridad se valida antes de
adaptarlo. `backup_pricing_schema_versions` es exclusiva de `service_role`; la
excepción de compatibilidad se deshabilita si otra migración cambia el esquema.

La migración de equipo registra los esquemas conocidos en
`private.team_backup_schema`; `backup_team_schema_versions` es exclusiva de
`service_role`. La huella excluye únicamente `profiles.can_discount` y
`can_credit`, ya que esos permisos no se restauran. Conserva así la compatibilidad
con copias existentes y con el cliente desplegado antes de la interfaz de equipo.
El servidor adapta las copias conocidas cuando corresponde, incluida la excepción
anterior a precios, y sigue rechazando huellas desconocidas.

Las copias pueden incluir perfiles de vendedores, pero no credenciales Auth. La
restauración exige identidad y negocio compatibles, conserva nombre, estado y
permisos actuales del vendedor y desactiva a los vendedores ausentes de la copia.
No reactiva cuentas ni restaura sesiones. Las ventas mantienen `created_by`.

La restauración:

1. Valida formato, integridad, alcance, proyecto, esquema y usuarios.
2. Exige `RESTAURAR NEGOCIO` o `RESTAURAR TODOS` según el alcance.
3. Obtiene un bloqueo temporal que activa mantenimiento e impide escrituras en las tablas protegidas, incluso para restaurar un solo negocio.
4. Crea una copia de seguridad del estado previo.
5. Carga imágenes con nombres nuevos y aplica los datos en una transacción SQL.
6. Libera el bloqueo al finalizar; el bloqueo también tiene vencimiento.

Los límites del código son 50 MB comprimidos, 180 MB descomprimidos, 24 MB de datos JSON, 100 MB de imágenes y hasta 2.000 imágenes al crear una copia. Un fallo puede dejar imágenes cargadas sin referencias; no debe asumirse limpieza automática de esos archivos.

## Verificaciones

Los comandos `test:rls`, `test:sales`, `test:reports`, `test:security`, `test:features`, `test:sessions`, `test:payments`, `test:accent`, `test:plans`, `test:maintenance`, `test:receivables` y `test:currency` usan el proyecto de `.env`. Consulta `package.json` y cada script antes de ejecutarlos: crean o modifican datos de prueba y deben usar un entorno destinado a pruebas.

`scripts/verify-weighted-products-local.mjs`, `scripts/verify-backups-local.mjs`
y `scripts/verify-product-pricing-local.mjs` verifican migraciones y SQL en PGlite
en memoria. La dependencia se instala con `npm ci`; `npm run test:pricing`
ejecuta el último. Estas pruebas no requieren `.env` ni modifican datos remotos.
