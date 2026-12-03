# Bistró contemporáneo

Las capturas citadas en esta guía se conservan localmente en docs/captures/.

Fase 1 del rediseño de Restaurant Manager. La interfaz combina una carta editorial con la densidad de una herramienta de servicio. El fondo marfil enmarca superficies blancas y la navegación oscura mantiene visible la sección activa. El símbolo original representa una campana de servicio con una línea de actividad. La versión reducida del favicon conserva su silueta.

## Fundamentos

| Uso | Valor |
| --- | --- |
| Acción principal y foco sobre claro | Granate `#722F37` |
| Hover de acción principal | Granate oscuro `#542128` |
| Fondo de trabajo y superficies | Marfil `#F7F3EB` y blanco `#FFFFFF` |
| Texto principal y secundario | `#292524` y `#75655D` |
| Divisores y contornos de control | `#D6C7BA` y `#947F72` |
| Navegación y foco sobre oscuro | `#302322` y `#F0C992` |

Los encabezados usan Georgia con alternativas serif del sistema. Los textos operativos, controles y tablas usan la sans-serif del sistema. Las referencias compactas usan una fuente monoespaciada del sistema y las cifras de tablas e importes se alinean con números tabulares. La aplicación prescinde de descargas de fuentes.

Los tokens viven en `src/index.css`. La escala de espacio va de 4 a 32 px y el margen lateral de las páginas se adapta al viewport. Los contornos de controles tienen un radio de 6 px y los paneles de 8 px. Las superficies son opacas y los diálogos usan un fondo de ocultación liso y sombra. Los CSS Modules conservan la distribución propia de cada vista.

El texto secundario alcanza 5,03:1 sobre marfil y el contorno de los campos alcanza 3,43:1 sobre el mismo fondo. Las parejas de texto y fondo semántico oscilan entre 6,68:1 y 7,16:1.

## Componentes y estados

- Los botones granate señalan acciones principales. Los secundarios usan superficie blanca y contorno, y los de riesgo usan el color semántico de error. Los controles de formulario conservan su semántica nativa, con una flecha común para selectores. La altura de referencia para interacción es de 44 px.
- La navegación indica la ruta activa con un fondo granate y un borde visible. En móvil se adapta a una cuadrícula de enlaces. Los anillos de foco usan granate sobre claro y dorado sobre la navegación oscura.
- Las tablas usan cabeceras sobre fondo tenue, divisores y cifras tabulares. Los diálogos conservan el foco y el cierre nativos. Las tarjetas usan una línea de contorno y una sombra discreta cuando necesitan elevación.
- Pendiente usa terracota, en preparación usa ámbar, listo y cerrado usan verde, servido usa azul y cancelado usa rojo. Cada estado conserva su texto. Las variantes `--color-*-soft` proporcionan los fondos correspondientes.
- El estado vacío presenta un mensaje en una superficie delimitada. Los errores usan los mensajes existentes y el color semántico de error. Los estados de carga conservan sus anuncios accesibles y emplean el mismo contenedor, cuadrícula o filas de la vista final.
- Los skeletons usan un pulso de color de 1,8 s y los controles usan transiciones de 150 ms. Con `prefers-reduced-motion` el pulso y el giro de actualización se detienen. La geometría de cada unidad conserva su referencia, mientras que el número de resultados y la longitud de los textos se conocen al recibir los datos.

## Evidencia visual

- Inicio de administración en escritorio, 1440 px (`bistro-inicio-1440.png`)
- Inicio de administración en móvil, 375 px (`bistro-inicio-375.png`)

La verificación en Chrome Headless con datos sintéticos cubrió 320, 375, 768, 1024, 1440 y 1920 px. La suite comprobó la geometría de Ventas y Configuración con una tolerancia de 1 px, los estados de Ventas y el recorrido de apertura de mesa a cobro con tacto emulado y teclado. Con latencia de 550 ms, descarga de 500 kbps y subida de 250 kbps, se repitió la comparación en Ventas a 375 px y en la primera tarjeta de la carta a 375 y 1440 px. También se comprobó la detención del pulso con movimiento reducido.

## Fase 2 · Acceso y servicio

El acceso combina la marca de fase 1 con una fotografía alojada en `public/bistro-interior.webp`. Fotografía de [Diego Arenas de Rodrigo](https://unsplash.com/photos/cozy-restaurant-interior-with-warm-lighting-and-exposed-brick-1SuTQ2sR88g) bajo la [licencia de Unsplash](https://unsplash.com/license).

La navegación agrupa los enlaces por operación, gestión y administración. En móvil deja a la vista las rutas prioritarias de cada perfil y el acceso a avisos de cocina para quienes sirven comandas. El menú contiene el perfil y las demás rutas autorizadas.

El inicio de administración muestra los cierres de venta, los pedidos del día, la ocupación actual y la evolución de los últimos siete días. Si el período tiene varias monedas, el selector del gráfico permite consultar cada una por separado. Sala y cocina disponen de sus comandas y acciones según los permisos de la sesión.

| Vista | Escritorio | Móvil |
| --- | --- | --- |
| Acceso | 1440 px (`fase-2-login-1440.png`) | 375 px (`fase-2-login-375.png`) |
| Inicio | 1440 px (`fase-2-dashboard-1440.png`) | 375 px (`fase-2-dashboard-375.png`) |

## Fase 3 · Plano de mesas

El plano agrupa las mesas por la zona registrada en la API. Reparte las mesas automáticamente y utiliza símbolos redondos de hasta cuatro plazas y rectangulares a partir de cinco. El dibujo muestra hasta dieciséis sillas por símbolo. La etiqueta conserva siempre la capacidad registrada. Las formas y posiciones son orientativas.

Los indicadores muestran la ocupación de todo el restaurante. Los filtros se aplican al plano y al listado compacto. El detalle se abre en un panel lateral en escritorio y sobre los resultados en pantallas estrechas. Cada operación conserva los permisos de la sesión y utiliza el diálogo y los datos de la API. La administración sugiere las zonas existentes en los formularios.

La carga reutiliza la geometría del plano, las filas y el detalle. Antes de recibir el catálogo, se reserva una zona con cuatro símbolos neutros. La cantidad de zonas, el número de mesas y la capacidad se ajustan al resultado de la API.

| Vista | Escritorio | Tablet | Móvil |
| --- | --- | --- | --- |
| Plano | 1440 px (`fase-3-plano-1440.png`) | 768 px (`fase-3-plano-768.png`) | 375 px (`fase-3-plano-375.png`) |
| Listado | 1440 px (`fase-3-listado-1440.png`) | 768 px (`fase-3-listado-768.png`) | 375 px (`fase-3-listado-375.png`) |
| Detalle | 1440 px (`fase-3-detalle-1440.png`) | 768 px (`fase-3-detalle-768.png`) | 375 px (`fase-3-detalle-375.png`) |

## Fase 4 · Carta y TPV

La carta reserva un encuadre 4:3 para la fotografía. Las tarjetas conservan la descripción y los alérgenos registrados y muestran la disponibilidad con texto. La carta y el TPV comparten la búsqueda y la navegación por categoría. La búsqueda admite términos sin tildes y consulta el nombre, la descripción y los alérgenos.

Administración puede asignar, cambiar y retirar la foto al guardar el plato. El navegador convierte JPG, PNG y WebP a WebP de hasta 512 KiB y 1200 píxeles por lado. La API comprueba el tamaño y la estructura del contenedor, descarta el perfil de color que puede incluir el navegador, rechaza los demás metadatos y las animaciones y sirve las fotos con el permiso de lectura de la carta. El documento del plato conserva la foto en MongoDB. El listado devuelve una versión para identificarla y las tarjetas descargan las fotos por separado conforme se necesitan.

Las fotos las aporta el restaurante y deben corresponder al plato que sirve, con los derechos necesarios para su uso. Las capturas muestran la carta sintética existente usando un plato dibujado en CSS y el icono `UtensilsCrossed` de la dependencia Lucide, con licencia ISC y componentes heredados de Feather con licencia MIT. La licencia se distribuye con el paquete `lucide-react`. La prueba de subida usa un patrón de color generado en Chrome y una base efímera. [Licencia de Lucide](https://github.com/lucide-icons/lucide/blob/main/LICENSE)

El TPV mantiene la carta a la izquierda y el resumen a la derecha a partir de 900 px. En pantallas más estrechas, el pie muestra el total y permite alternar entre carta y resumen. El borrador separa las líneas nuevas de las que ya recibió cocina. El alta envía la comanda y presenta el importe confirmado por la API. Las observaciones están disponibles al editar una comanda cuando su estado y los permisos lo permiten.

| Vista | Escritorio | Tablet | Móvil |
| --- | --- | --- | --- |
| Carta | 1440 px (`fase-4-carta-1440.png`) | 768 px (`fase-4-carta-768.png`) | 375 px (`fase-4-carta-375.png`) |
| Categorías | 1440 px (`fase-4-categorias-1440.png`) | 768 px (`fase-4-categorias-768.png`) | 375 px (`fase-4-categorias-375.png`) |
| Creación de comanda | 1440 px (`fase-4-crear-1440.png`) | 768 px (`fase-4-crear-768.png`) | 375 px (`fase-4-crear-375.png`) |
| Resumen de comanda | 1440 px (`fase-4-crear-1440.png`) | 768 px (`fase-4-resumen-768.png`) | 375 px (`fase-4-resumen-375.png`) |
| Detalle de comanda | 1440 px (`fase-4-detalle-1440.png`) | 768 px (`fase-4-detalle-768.png`) | 375 px (`fase-4-detalle-375.png`) |

La prueba en Chrome comprobó la carta, las categorías, la creación y el detalle a 320, 375, 768, 1024, 1440 y 1920 px. Comparó la geometría de carga con una tolerancia de 1 px bajo 550 ms de latencia, 500 kbps de descarga y 250 kbps de subida. También comprobó el foco por teclado, la activación táctil, la preferencia de movimiento reducido y la recepción en cocina de una sola comanda tras dos pulsaciones seguidas.

## Fase 5 · Pantalla de cocina

El tablero agrupa las comandas en pendientes, en preparación y listas. Cada columna muestra su total y ordena los tickets de más antiguo a más reciente. Los filtros de mesa y estado acotan la vista. El modo de pantalla completa mantiene a la vista los controles del tablero.

Los tickets toman la hora de entrada de la API y muestran el tiempo transcurrido en horas, minutos y segundos. La etiqueta «Mayor espera» identifica las comandas más antiguas de la cola pendiente cuando hay varias con hora de entrada. El progreso refleja la cantidad de platos listos. Las observaciones de cocina tienen un bloque propio.

El tablero usa la cola de cocina para la preparación y el listado de comandas para consultar las listas. Cuando el perfil puede leer mesas y carta, se muestra el camarero asignado a la apertura que corresponde a la comanda y los alérgenos declarados en la carta. El sondeo añade un aviso de entrada y mantiene el contenido existente durante la actualización.

| Escritorio | Tablet | Móvil | Pantalla completa |
| --- | --- | --- | --- |
| 1440 px (`fase-5-kds-escritorio-1440.png`) | 768 px (`fase-5-kds-tablet-768.png`) | 375 px (`fase-5-kds-movil-375.png`) | 1920 px (`fase-5-kds-pantalla-completa-1920.png`) |

La prueba focalizada de Chrome comparó las cabeceras de columna y los tickets de dos líneas con una tolerancia de 1 px a 320, 375, 768, 1024, 1440 y 1920 px. La carga se simuló con 550 ms de latencia, 500 kbps de descarga y 250 kbps de subida. La geometría varía con la cantidad de platos y con los detalles que devuelve la API. Se comprobó el foco por teclado, la activación táctil, el movimiento reducido y la conservación del foco y la posición del ticket al recibir otra comanda. El recorrido con la API local verificó las transiciones por plato, el aviso a sala y la retirada del ticket cuando se sirve.

## Fase 6 · Cobros, ventas y estadísticas

La cuenta enfrenta el desglose de la comanda al medio de cobro. En pantallas estrechas ambos bloques se apilan. Los controles de efectivo y tarjeta usan un grupo de selección nativo. Cuando la API confirma el cierre, el diálogo muestra la liberación de la mesa y un resumen interno de la operación sin validez fiscal.

El historial muestra los importes, el número de ventas y el ticket medio de la moneda seleccionada. Cuando la respuesta está paginada, los indicadores se refieren a la página visible. El detalle conserva las referencias completas y recupera el desglose histórico si el perfil tiene permiso para leerlo. El CSV usa los filtros aplicados al historial.

Estadísticas usa el período de siete días devuelto por la API. La evolución, la distribución de métodos y la comparativa se consultan por moneda. La comparativa requiere ventas en dos días distintos de la moneda seleccionada. El ranking de platos muestra unidades y refleja el agregado del período que ofrece la API.

| Vista | Escritorio | Tablet | Móvil |
| --- | --- | --- | --- |
| Cobro | 1440 px (`fase-6-cobro-1440.png`) | 768 px (`fase-6-cobro-768.png`) | 375 px (`fase-6-cobro-375.png`) |
| Historial | 1440 px (`fase-6-ventas-1440.png`) | 768 px (`fase-6-ventas-768.png`) | 375 px (`fase-6-ventas-375.png`) |
| Estadísticas | 1440 px (`fase-6-estadisticas-1440.png`) | 768 px (`fase-6-estadisticas-768.png`) | 375 px (`fase-6-estadisticas-375.png`) |

Confirmación de cobro con tarjeta y mesa liberada, 1440 px (`fase-6-cobro-confirmado-1440.png`).

Chrome comprobó los anchos de 320, 375, 768, 1024, 1440 y 1920 px, la ausencia de desbordamiento de página y la geometría de carga con una tolerancia de 1 px en las regiones medidas. Se simularon 550 ms de latencia, 500 kbps de descarga y 250 kbps de subida. Los recorridos usaron una API real de desarrollo con bases efímeras y datos sintéticos. Se verificaron ambos métodos de cobro, la liberación de mesa, el doble envío, el reintento idempotente, los permisos, los filtros, el CSV, el foco por teclado y la interacción táctil. Las respuestas controladas de estadísticas cubrieron las monedas múltiples, los estados de vacío y error y la comparativa.


## Fase 7 · Equipo, perfil y configuración

El directorio muestra el total de cuentas activas y la distribución de todas las cuentas por rol. La búsqueda consulta el correo y, para la cuenta de la sesión, el nombre visible que devuelve el perfil. Los colores de los avatares y las etiquetas distinguen administración, sala y cocina. El editor permite revisar el nuevo rol y estado antes de confirmar. Cambiar cualquiera de ellos cierra las sesiones del empleado.

El perfil reúne la identidad, las preferencias y la seguridad. Cada campo de contraseña tiene su propio control de visibilidad. El cambio de contraseña conserva la validación y el cierre de sesiones existentes.

Configuración agrupa los datos del restaurante, el contacto, la moneda y la zona horaria. El horario usa un intervalo por día abierto, con cierre al día siguiente cuando corresponde. La interfaz indica si quedan cambios por guardar. El selector de moneda y el de zona horaria muestran las opciones que devuelve la API.

| Vista | Escritorio | Tablet | Móvil |
| --- | --- | --- | --- |
| Empleados | 1440 px (`fase-7-empleados-1440.png`) | 768 px (`fase-7-empleados-768.png`) | 375 px (`fase-7-empleados-375.png`) |
| Perfil | 1440 px (`fase-7-perfil-1440.png`) | 768 px (`fase-7-perfil-768.png`) | 375 px (`fase-7-perfil-375.png`) |
| Configuración | 1440 px (`fase-7-configuracion-1440.png`) | 768 px (`fase-7-configuracion-768.png`) | 375 px (`fase-7-configuracion-375.png`) |

Durante la carga se mantiene la geometría de los formularios y de las filas visibles. El directorio reserva tres filas hasta conocer cuántas cuentas devuelve la API. Los nombres y correos largos pueden ocupar más espacio en el perfil.

Chrome comparó la geometría de carga y resultado con una tolerancia de 1 px en las regiones medidas a 320, 375, 768, 1024, 1440 y 1920 px, sin desbordamiento horizontal. Las solicitudes se probaron con 550 ms de latencia, 500 kbps de descarga y 250 kbps de subida. El recorrido focalizado usó la API local con datos sintéticos y comprobó el alta, cambio de rol, desactivación, reactivación, filtros, preferencias, contraseña, configuración persistente, permisos, errores de carga, foco, tacto y movimiento reducido.
