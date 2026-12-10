type ReleaseChange = {
  kind: "feature" | "fix";
  title: string;
  description: string;
};

type AppRelease = {
  version: string;
  date: string;
  summary: string;
  changes: readonly ReleaseChange[];
};

// Solo cambios importantes para los negocios; excluir ajustes del panel administrativo.
// Versiones públicas, de más reciente a más antigua. Guía: docs/RELEASES.md.
export const APP_RELEASES: readonly AppRelease[] = [
  {
    version: "1.7.0",
    date: "2026-12-10",
    summary: "Cobra y calcula vuelto en bolívares, consulta el equivalente del vuelto en dólares y trabaja con una caja más compacta.",
    changes: [
      {
        kind: "feature",
        title: "Efectivo y vuelto en bolívares",
        description: "Configura la moneda de cada método en efectivo para separar Efectivo USD y Efectivo Bs. Al cobrar en bolívares, la caja muestra el monto exacto por cobrar y el vuelto en bolívares; al cobrar en dólares, muestra debajo el equivalente del vuelto en bolívares.",
      },
      {
        kind: "feature",
        title: "Caja más compacta y resumen fijo",
        description: "Los campos de descuento y nota arrancan contraídos para aprovechar mejor la pantalla, mientras que el total y el botón de confirmar venta permanecen siempre visibles al fondo del carrito.",
      },
    ],
  },
  {
    version: "1.6.0",
    date: "2026-12-09",
    summary: "Gestiona proveedores, registra compras y lleva el saldo de tus facturas a crédito.",
    changes: [
      {
        kind: "feature",
        title: "Proveedores y reposición",
        description: "Vincula productos a su proveedor principal, consulta faltantes y prepara pedidos por WhatsApp.",
      },
      {
        kind: "feature",
        title: "Compras y cuentas por pagar",
        description: "Registra facturas de contado o a crédito, actualiza existencias y costos, y controla vencimientos y abonos. El módulo se activa por negocio.",
      },
    ],
  },
  {
    version: "1.5.0",
    date: "2026-12-09",
    summary: "Vende productos por litro y registra precios de venta con hasta cuatro decimales.",
    changes: [
      {
        kind: "feature",
        title: "Venta por litro",
        description: "Define el precio por litro y elige mililitros o litros en caja. Monii ajusta el inventario y lleva las cantidades al comprobante y a tus reportes.",
      },
      {
        kind: "feature",
        title: "Precios de venta con hasta cuatro decimales",
        description: "Usa más precisión en los precios fijos o calculados por porcentaje, incluidos los precios por unidad, kilo, litro o empaque. Monii redondea a centavos el importe a cobrar.",
      },
    ],
  },
  {
    version: "1.4.0",
    date: "2026-12-07",
    summary: "Vende por unidad o por empaque y lleva un solo inventario para cada producto.",
    changes: [
      {
        kind: "feature",
        title: "Venta por unidad y por empaque",
        description: "Agrega cajas, paquetes u otras presentaciones a un producto. Cada empaque tiene su propio precio fijo y puede tener su propio código de barras. Todas las ventas descuentan unidades del mismo inventario.",
      },
      {
        kind: "feature",
        title: "Reposición por unidad o por empaque",
        description: "Agrega existencias en unidades sueltas o en empaques. Monii convierte los empaques a unidades y actualiza el inventario del producto.",
      },
    ],
  },
  {
    version: "1.3.0",
    date: "2026-12-07",
    summary: "Registra costos con más precisión, elimina productos sin historial y cobra en bolívares con un redondeo consistente.",
    changes: [
      {
        kind: "feature",
        title: "Costos con hasta cuatro decimales",
        description: "Registra los costos de tus productos con hasta cuatro decimales para calcular precios y márgenes con mayor precisión.",
      },
      {
        kind: "feature",
        title: "Borrado seguro de productos",
        description: "Elimina del catálogo los productos que no tengan ventas ni ajustes de inventario. Si tienen historial, puedes desactivarlos.",
      },
      {
        kind: "fix",
        title: "Redondeo consistente en bolívares",
        description: "En las ventas nuevas, el importe en bolívares se redondea hacia arriba por artículo o porción. La suma exacta de esos importes se muestra en el total, el comprobante y WhatsApp. Los comprobantes anteriores se conservan tal como se emitieron.",
      },
    ],
  },
  {
    version: "1.2.0",
    date: "2026-12-03",
    summary: "Atiende dos ventas a la vez y calcula el vuelto en el punto de venta.",
    changes: [
      {
        kind: "feature",
        title: "Dos carritos abiertos",
        description: "Alterna entre dos ventas sin perder los productos, el cliente ni los datos de pago. Al cobrar una, puedes retomar la otra desde el comprobante.",
      },
      {
        kind: "feature",
        title: "Vuelto en efectivo",
        description: "Indica cuánto efectivo recibiste y consulta el vuelto antes de confirmar, incluso si combinas varios métodos de pago. El comprobante conserva los dos importes en la moneda base del negocio.",
      },
    ],
  },
  {
    version: "1.1.0",
    date: "2026-10-09",
    summary: "Cuentas individuales para el equipo de tu negocio.",
    changes: [
      { kind: "feature", title: "Usuarios vendedores", description: "Crea vendedores desde Configuración → Equipo, autoriza descuentos o crédito y desactiva cuentas conservando su historial. Cada vendedor puede registrar ventas y consultar sus propias operaciones." },
      { kind: "feature", title: "Identificación de quien realizó cada venta", description: "Consulta el nombre del usuario en el historial y en el comprobante de cada venta. Filtra las operaciones por integrante del equipo y exporta esta información." },
    ],
  },
  {
    version: "1.0.0",
    date: "2026-10-09",
    summary: "Inicio del registro de versiones con las funciones importantes incorporadas recientemente.",
    changes: [
      {
        kind: "feature",
        title: "Precios por porcentaje",
        description: "Elige precio fijo, incremento individual sobre el costo o porcentaje global de la tienda. Al cambiar el porcentaje global, los productos vinculados se actualizan y las ventas anteriores conservan sus precios.",
      },
      {
        kind: "feature",
        title: "Notificaciones para los negocios",
        description: "Recibe avisos informativos, importantes o urgentes del administrador, consulta su historial y confirma su lectura desde tu perfil.",
      },
      {
        kind: "feature",
        title: "Instalación guiada de la aplicación",
        description: "Instala Monii desde Chrome o Android cuando el navegador lo permita. En iPhone y iPad, consulta las instrucciones para añadirla a la pantalla de inicio.",
      },
    ],
  },
];

export const CURRENT_APP_VERSION = APP_RELEASES[0].version;
