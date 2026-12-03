# Restaurant Manager

[Demostración Maison Granate, ejecución local y despliegue futuro](docs/DEMO.md) · [Auditoría final](docs/PHASE_8_AUDIT.md)

## Arranque y pruebas

Usa Node.js 24 y ejecuta estos comandos desde la raíz de Restaurant Manager. Instala con `npm ci` en cada repositorio si faltan sus dependencias.

```powershell
.\automation\dev.ps1 -Action Start
.\automation\dev.ps1 -Action Check
npm --prefix frontend run build
npm --prefix frontend run lint
npm --prefix backend test -- --test-concurrency=1
npm --prefix frontend run test:e2e
.\automation\dev.ps1 -Action Stop
```

La aplicación se abre en `http://localhost:5173/`. Vite usa `VITE_API_URL` con base `http://localhost:4000/api`. El lanzador comprueba el primario local `restaurant-manager-dev` en `127.0.0.1:27127`. Sigue [Entorno y automatización](../automation/README.md) para sembrar `restaurant_manager_dev` con datos sintéticos, inyectar las contraseñas de las tres cuentas `fixture-<rol>@example.test` y localizar Google Chrome.

La suite de backend crea bases temporales para las pruebas de API, modelos y fixtures. La suite E2E crea otra base por ejecución, levanta la API y Vite en loopback y abre sesiones independientes en Google Chrome Headless. El recorrido parte de la mesa 904, libre en el fixture, y cobra dos unidades de crema de calabaza por 11,00 USD. Se comprueban la venta única tras el reintento y la liberación de la mesa.

## Puntos de entrada para el rediseño

| Vista o flujo | Archivos de entrada |
| --- | --- |
| Montaje, rutas, foco y navegación por rol | [main.jsx](src/main.jsx), [App.jsx](src/App.jsx), [access.js](src/access.js), [Sidebar](src/components/Sidebar/Sidebar.jsx), [estilos globales](src/index.css) |
| Acceso, sesión y perfil | [LoginPage](src/pages/LoginPage.jsx), [AuthContext](src/context/AuthContext.jsx), [Axios](src/api/axios.js), [ProfilePage](src/pages/ProfilePage/ProfilePage.jsx) |
| Inicio, indicadores y pedidos listos | [HomePage](src/pages/HomePage/HomePage.jsx), [RestaurantIndicators](src/pages/HomePage/RestaurantIndicators.jsx), [ReadyOrdersPage](src/pages/HomePage/ReadyOrdersPage.jsx), [ReadyOrdersProvider](src/components/Sidebar/ReadyOrdersProvider.jsx) |
| Mesas y comanda | [TablePanel y TableDetail](src/pages/TablesPage/TablePanel.jsx), [OrderComposer](src/pages/TablesPage/OrderComposer.jsx), [TablesPage](src/pages/TablesPage/TablesPage.jsx) |
| Preparación, detalle y cobro | [KitchenPage](src/pages/KitchenPage/KitchenPage.jsx), [OrderCard](src/components/OrderCard/OrderCard.jsx), [OrderDetailModal](src/components/OrderDetailModal/OrderDetailModal.jsx), [OrderAccount](src/components/OrderDetailModal/OrderAccount.jsx) |
| Catálogo y administración | [MenuPage](src/pages/MenuPage/MenuPage.jsx), [CategoriesPage](src/pages/CategoriesPage/CategoriesPage.jsx), [EmployeesPage](src/pages/EmployeesPage/EmployeesPage.jsx), [RestaurantSettingsPage](src/pages/RestaurantSettingsPage/RestaurantSettingsPage.jsx), [SalesPage](src/pages/SalesPage/SalesPage.jsx) |

Cada vista cuenta con estilos CSS Modules. Mantén los nombres accesibles de los controles y el foco de navegación, apertura y cierre de diálogos al cambiar las vistas. Usa los estados de carga, error y vacío de sus componentes. Las pruebas de navegador viven en [restaurant-flow.test.mjs](test/restaurant-flow.test.mjs).

## Contratos que usa la interfaz

Las rutas de producto, pedidos y administración se montan en [backend/src/app.js](../backend/src/app.js). La [matriz de permisos](../backend/PERMISSIONS.md), los [modelos](../backend/MODELS.md) y el [registro de auditoría](../automation/audit-038.md) enlazan las reglas y pruebas de cada flujo. El backend decide acceso, estado, precio y total. Las vistas consumen capacidades y mensajes de la API.

- `POST /api/auth/login` y `GET /api/auth/verify` devuelven `user`, `csrfToken` y `expiresAt`. El inicio de sesión también devuelve un `message`. Axios incluye la cookie HttpOnly con las solicitudes y el encabezado `X-CSRF-Token` en escrituras con sesión. La navegación usa `user.permissions` y las acciones de estado usan `user.orderTransitions`.
- Los errores operativos devuelven `message` y, cuando existe un código de dominio, `code`. Trata `401 SESSION_INVALID` como sesión caducada o revocada, `403 CSRF_INVALID` como fallo de protección, `403 FORBIDDEN` como permiso insuficiente y `409` como conflicto de la operación. Los errores de lectura de JSON devuelven un mensaje genérico.
- Las mesas enlazan la apertura activa con `opening._id` y, si existe, `opening.order`. La creación de comanda usa mesa, apertura, moneda esperada e identificadores de productos y cantidades. Para editar se envía la revisión vigente. Los importes de líneas y la moneda provienen de los snapshots persistidos por el servidor.
- La cuenta interna expone `lines`, `totalMinor`, `currency`, `accountRevision` y `canRegisterPayment`. El cobro nuevo recibe `method`, `idempotencyKey` y `accountRevision`. Guarda la clave durante los reintentos de la misma solicitud. La respuesta contiene `payment` y `sale`, con `201` al crear el cobro y `200` en un reintento confirmado. La cuenta es un comprobante interno.
- Inicio usa `GET /api/orders` con filtros y cursor. Cocina y servicio tienen colas propias. Ventas consume `GET /api/sales` con `page`, `from`, `to` y `method`. La exportación usa los mismos filtros. Conserva los importes en unidades menores y la moneda de cada venta.
