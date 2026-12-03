# Auditoría final de Restaurant Manager

Comprobaciones del 2 y 3 de diciembre de 2026. Node.js 24.11.1, Chrome 158.0.8127.38 Headless y MongoDB sintético de loopback. Las pruebas conectadas usan bases efímeras separadas y la demostración pública usa un alojamiento estático local con los encabezados de `vercel.json`.

## Alcance

Se revisó el inventario de las 38 tareas, la auditoría anterior y las siete fases de diseño. El recorrido de la fase 8 cubre la compilación pública y conserva un recorrido independiente con la API conectada. [Auditoría 038](../../automation/audit-038.md) · [Fases de diseño](DESIGN_DIRECTION.md)

| Área | Evidencia |
|---|---|
| Arranque, sesión, roles y navegación | Arranque y CORS comprobados por `dev.ps1 -Action Check`. La suite del backend comprueba login, cookies, CSRF, revocación, expiración, límites y matriz de rutas privadas. La demo comprueba acceso sin credenciales, cambio de rol, acceso denegado y restauración en la recarga. |
| Modelos, catálogo, categorías y precios | La suite verifica diagnóstico y migraciones, validación de precios y cantidades, referencias, escritura concurrente y snapshots. La demo usa precios en céntimos y no toma el importe de la solicitud. |
| Mesas y comandas | Se cubren apertura simultánea, asignación, traslado, liberación, alta, edición, cancelación, filtros, trazabilidad y conflictos. El recorrido de la demo abre la mesa 1 y crea una comanda con un total de 9,80 EUR. |
| Cocina y avisos | La API valida permisos y transiciones por línea. El recorrido de la demo inicia y termina el plato, vuelve a sala y lo marca servido. La suite conectada ejercita además el sondeo, los avisos y la retención de foco. |
| Cuenta, cobro y ventas | La suite del backend prueba cierre concurrente, recuperación, unicidad e idempotencia. La demo comprueba en Chrome que la venta aparece en el historial, que la mesa se libera y que el reinicio elimina la venta nueva. El historial etiqueta los totales de página y el ranking indica el alcance del agregado, que incluye alimentos y bebidas. |
| Equipo, perfil y configuración | La API valida administración de empleados, conservación de permisos y revocación al cambiar credenciales o roles. La demo muestra 12 empleados y restringe las operaciones de cuenta. Las pantallas de configuración y perfil se visitan en los seis anchos. |
| Fotografías y archivos | La API comprueba autorización, tipo, estructura y tamaño de WebP y rechaza metadatos no admitidos. En el portfolio, Chrome decodificó los 40 WebP de 640 × 426 px. También se revisó visualmente la correspondencia de los 40 productos. |
| Aislamiento y límites | Dos contextos de Chrome comprobaron que abrir una mesa en una visita no modifica la otra. Se comprobaron persistencia al recargar, borrado al reiniciar, caducidad de una hora, roles simulados, ausencia de llamadas a API y bloqueo de conexiones por CSP en la compilación de portfolio. |

## Resultados de la auditoría anterior

| Comprobación | Resultado |
|---|---|
| `dev.ps1 -Action Check` | Correcto. Vite, `/ping`, primario local, rechazo anónimo del catálogo y CORS. |
| `npm run lint`, `npm run build`, `npm run build:demo` | Correctos. |
| `npm test -- --test-concurrency=1` en backend | 29 de 29. El escenario de sembrado de fase 4 pasó. El primer pase en paralelo agotó el tiempo de una migración y el siguiente pase tuvo un timeout HTTP de catálogo. El pase final secuencial completó ambos casos. |
| `npm run test:e2e` | 13 de 13, sin omitidas, con Google Chrome y su sandbox nativo. Completó los recorridos conectados de 375 px con tacto y 1440 px con teclado, cocina, red lenta, estadísticas y gestión de equipo. |
| `npm run test:demo` | 4 de 4, sin omitidas. Chrome con sandbox nativo, recorrido completo, aislamiento, recarga, reinicio y 14 vistas en 320, 375, 768, 1024, 1440 y 1920 px sin desbordamiento de página. Teclado, foco visible, activación táctil a 375 px y preferencia de movimiento reducido emulada. |
| `npm audit` | Frontend de 21 avisos a 0 y backend de 8 a 0 después de actualizaciones compatibles. Se incluyeron las dependencias de desarrollo. |
| Búsqueda de secretos | Sin coincidencias para las firmas revisadas de claves privadas, tokens AWS y GitHub, JWT y URI de MongoDB con credenciales en las copias de trabajo, archivos públicos y los 7 commits de frontend y 29 de backend alcanzables desde las refs locales. |

Las aserciones de geometría con red lenta se aplican a las regiones medidas por la suite conectada. El número de filas y de zonas de algunos skeletons varía respecto a resultados con más datos. No hay una prueba de equivalencia geométrica sobre todos los diálogos para todas las cardinalidades, ni una auditoría exhaustiva de cada combinación de foco y tacto.

En el primer intento conectado el navegador cerró CDP en el entorno restringido y el resultado fue 0 de 13. El intento de diagnóstico en loopback sin sandbox dio 7 de 13. La ejecución con el sandbox de Chrome activo dio 9 de 13, con cuatro fallos de acceso después de acumular intentos en una API compartida. Los cuatro escenarios afectados pasaron al asignar a cada uno su API y base efímera. Se mantuvieron el límite de inicio de sesión, las comprobaciones y los tiempos de espera. El controlador de MongoDB emite un aviso de obsolescencia de `timeoutMS` en la automatización local.

El primer pase focalizado regeneró capturas de fase 7 en `docs/captures/`. La última suite conectada usó una carpeta de auditoría separada. Las 14 capturas nuevas están en `frontend/portfolio/`, ruta excluida de Git. Hay diez capturas de 1440 × 1000 px y cuatro de 375 × 800 px. [Guía de la demo](DEMO.md) · [Procedencia de las imágenes](PHOTOGRAPHY.md)

## Validación de publicación del 3 de diciembre de 2026

Se usaron Node.js 24.11.1, Chrome 158.0.8127.38 Headless y datos sintéticos. La ejecución inicial bajo el entorno de pruebas restringido produjo 0 de 14 en la suite conectada y 4 de 5 en la demo. Chrome cerró CDP antes de poder abrir los contextos o habilitar la página. Los pases de navegador siguientes se lanzaron con el sandbox nativo de Chrome y perfiles temporales.

| Comprobación | Resultado |
|---|---|
| Backend | 29 de 29 en el pase secuencial registrado arriba. Se reutilizó ese resultado. |
| Chrome con API real | `npm run test:e2e` pasó 14 de 14 en una sola ejecución de 365,317 s, sin fallos, omisiones ni cancelaciones. El caso nuevo verificó observaciones, bebidas directas antes que platos pendientes, exclusión de bebidas directas de la cola de cocina, edición de líneas y cobro. El pase integral sustituye como evidencia al resultado inicial comunicado de 11 de 14 y a las tres comprobaciones individuales. |
| `dev.ps1 -Action Check` | Correcto. Vite, `/ping`, primario de loopback, rechazo del catálogo anónimo y CORS. |
| Lint y compilaciones | `npm run lint`, `npm run build` y `npm run build:demo` correctos. La compilación normal apuntó a la API de loopback. |
| Demo | 5 de 5, sin omisiones ni cancelaciones. Se verificaron los seis pasos del tutorial, omisión y reinicio, observaciones generales y por línea, preparación en cocina, servicio directo de la bebida, cobro de 12,40 EUR y registro de la venta. |
| Aislamiento | Dos contextos independientes de Chrome. Abrir la mesa 1 en el primero dejó la misma mesa libre en el segundo. Pasaron persistencia en recarga, reinicio de la demo y caducidad de sesión simulada. |
| Responsive y acceso | Tres estados nuevos (tutorial, TPV con observaciones y detalle con servicio mixto) pasaron 12 viewports cada uno. En vertical se usaron 320 × 800, 375 × 800, 768 × 900, 1024 × 1104, 1440 × 1520 y 1920 × 2000. En horizontal se usaron 320 × 240, 375 × 295, 768 × 688, 1024 × 900, 1440 × 900 y 1920 × 900. Se comprobaron los límites del contenido, el foco dentro de los diálogos y la activación del resumen por tacto. El flujo comprueba también Tab, Enter y activaciones táctiles de servicio a 375 px. |
| Portfolio | 14 capturas regeneradas y 3 añadidas. Hay 17 PNG en `frontend/portfolio/`, con 12 de 1440 × 1000 y 5 de 375 × 800. Se revisaron visualmente el tutorial, el TPV mixto con observaciones y la confirmación de servicio en móvil. |

Se amplió la prueba existente de la demo con aserciones de viewport, orientación, foco y contenido de las nuevas vistas. El primer pase con sandbox nativo llegó al TPV y detectó una lectura de foco anticipada en la aserción añadida. El control de resumen aplica el foco en el siguiente cuadro de animación. La prueba espera a que el foco llegue al resumen.

### Geometría con dos volúmenes de datos

Se abrieron el TPV, el detalle de comanda y la cuenta interna en los mismos 12 viewports de la matriz responsive. Chrome emuló 550 ms de latencia, 62 500 B/s de bajada y 31 250 B/s de subida. Se midieron las coordenadas y dimensiones antes y después de recibir la respuesta real de la API de loopback, con tolerancia de 1 px CSS. Se usaron catálogos de 3 y 10 productos y comandas servidas de 1 y 8 líneas con observaciones generales y por línea.

| Diálogo | Volumen | Casos dentro de tolerancia | Variación máxima por región |
|---|---|---:|---|
| TPV | 3 productos | 12 de 12 | 0 px en caja, cabecera, primera ficha y pie. |
| TPV | 10 productos | 12 de 12 | 0 px en caja, cabecera, primera ficha y pie. |
| Detalle | 1 línea | 0 de 12 | Caja 78,2 px, cabecera 0 px, primera línea 44 px, pie 43,9 px. |
| Detalle | 8 líneas | 0 de 12 | Caja 646,7 px, cabecera 0 px, primera línea 44 px, pie 974,6 px. |
| Cuenta | 1 línea | 12 de 12 | 0 px en caja, cabecera, panel de resumen y selector de pago. |
| Cuenta | 8 líneas | 12 de 12 | 0 px en caja, cabecera, panel de resumen y selector de pago. |

48 de 72 casos quedaron dentro de tolerancia en esta medición inicial. Los 72 mantuvieron el diálogo dentro del viewport, sin desbordamiento horizontal interno, y restauraron el foco al cerrar.

### Corrección focalizada del detalle de comanda

Desde Mesas el diálogo recibe el identificador de la comanda y dibujaba una sola línea provisional. El aviso provisional, las líneas, sus observaciones y el historial recibidos cambiaban la altura del contenido y la posición del pie. Desde Inicio ya estaban disponibles las líneas y las observaciones. En una medición previa desde Inicio, 23 de 24 casos quedaron dentro de 1 px en las cuatro regiones originales y el historial provocó una diferencia de 16,390625 px en la caja a 375 × 800.

El detalle usa las líneas, observaciones, estado y acciones disponibles al abrir. El historial conserva un área de lectura con desplazamiento interno. Desde Mesas la altura se adapta al viewport y la zona de contenido se desplaza dentro del diálogo, con la cabecera y las acciones disponibles fuera de esa zona.

| Acceso al detalle | 1 línea | 8 líneas | Diferencia máxima |
|---|---:|---:|---|
| Inicio, con líneas disponibles al abrir | 12 de 12 | 12 de 12 | 0 px CSS en caja, cabecera, primera línea, pie, contenido, ficha y metadatos. |
| Mesas, con volumen desconocido al abrir | 12 de 12 | 12 de 12 | 0 px CSS en caja, cabecera y área desplazable de contenido. |

Se mantuvieron los 550 ms de latencia, los caudales indicados arriba y la tolerancia de 1 px CSS. Se comprobaron los mismos seis anchos en vertical y horizontal, los límites del viewport, el desbordamiento horizontal, el foco inicial y su restauración al cerrar. En 320 × 240 se comprobó el desplazamiento interno con ocho líneas.

`npm run lint` y `npm run build` pasaron. La prueba focalizada de Chrome pasó 1 de 1 en 53,581 s. Incluyó Tab, Enter, apertura y cierre táctiles a 375 px, movimiento reducido, error HTTP, reintento y comanda vacía. Chrome se ejecutó con un perfil temporal y `E2E_CHROME_NO_SANDBOX=1` en loopback después de que el sandbox nativo cerrara CDP en el entorno restringido.
