# Demostración de Maison Granate

## Probar localmente

Con Node.js 24, desde `frontend/` en PowerShell:

```powershell
npm ci
npm run dev -- --mode demo --host 127.0.0.1
```

Abre la URL que imprime Vite, normalmente `http://127.0.0.1:5173/`. La raíz lleva a la pantalla de acceso al iniciar una visita. Explora como camarero, abre la mesa 1 y crea una comanda. Desde el selector superior pasa a cocinero e inicia y termina cada plato. Vuelve a camarero, abre «Listos para servir», sirve la comanda y cobra desde «Ver cuenta interna» en la mesa. Como administrador, consulta el historial y las estadísticas. «Reiniciar demo» restablece los datos de la pestaña.

Para probar la pantalla de inicio de sesión habitual con sus accesos de demostración, quita `VITE_DEMO_ONLY` y usa el lanzador de desarrollo desde la raíz. Revisa las instrucciones de arranque, las bases de prueba y el aprovisionamiento local en la [guía de automatización](../../automation/README.md).

```powershell
Remove-Item Env:VITE_DEMO_ONLY -ErrorAction SilentlyContinue
.\automation\dev.ps1 -Action Start
.\automation\dev.ps1 -Action Check
```

## Datos y operaciones

La demo usa 20 mesas y 12 empleados ficticios, 40 productos en ocho categorías, seis mesas ocupadas con comandas en distintos estados y 240 ventas sintéticas de los 30 días anteriores. Los datos se reproducen para la fecha de arranque. Las ventas se calculan a partir de las líneas de cada comanda, con importes en céntimos y fechas de Madrid. La moneda es EUR. La carta incluye alérgenos ilustrativos de cada receta. [Procedencia de las imágenes](PHOTOGRAPHY.md)

**Todas las operaciones de la demo son simulaciones locales.** El adaptador de Axios entrega a las pantallas sus datos habituales y aplica permisos y transiciones sobre registros sintéticos. Incluye carta y categorías, administración de mesas, aperturas, asignación, traslado y liberación, comandas y cocina, cobro en efectivo o tarjeta, indicadores, historial, CSV, configuración y preferencias. Se puede explorar y filtrar el directorio de empleados. Las altas y cambios de acceso, los cambios de contraseña y las cargas de fotografías están fuera del modo demo.

Cada pestaña mantiene su sesión en `sessionStorage`; el cambio de perfil conserva la misma sesión y los cambios. La expiración es de una hora desde el inicio. La sesión se elimina al salir o caducar. El reinicio genera un nuevo lote y plazo. El cierre de pestaña queda sujeto al ciclo de vida de `sessionStorage` del navegador. Duplicar una pestaña puede copiar el estado inicial sin sincronizar cambios posteriores. Si el almacenamiento está bloqueado, los datos se mantienen en memoria hasta recargar. El adaptador limita el estado a 800 000 caracteres y cada cuerpo de operación a 16 000 caracteres. Las escrituras actualizan una copia del estado y se aplican completas tras superar la validación.

El artefacto con `VITE_DEMO_ONLY=true` elimina el acceso por credenciales y la URL de API. Solo sirve HTML, JS, CSS e imágenes y puede publicarse en un origen dedicado sin servidor de operaciones, cookies de sesión, MongoDB, pasarela de pago ni canal de comunicaciones. Los permisos simulados protegen la experiencia de la interfaz y el visitante controla sus propios datos de navegador. La autenticación y las transacciones de la aplicación conectada siguen siendo responsabilidad de la API real.

## Alojamiento futuro

**Coste estimado de 0 €/mes** con el subdominio `.vercel.app` de Vercel Hobby y dentro de sus cuotas. Hobby se limita a uso personal y no comercial. Si se agota una cuota, puede ser necesario esperar a su renovación. [Vercel Hobby](https://vercel.com/docs/plans/hobby)

Cuando se autorice la publicación y estos cambios estén en `main` de GitHub, abre **Add New → Project** en Vercel Hobby e importa `samuelmeleroWEB/FrontRestaurant`. Usa estos ajustes.

| Ajuste | Valor |
|---|---|
| Production Branch | `main` |
| Root Directory | Raíz del repositorio (`.`) |
| Framework Preset | Vite |
| Node.js Version | `24.x` |
| Install Command | `npm ci` |
| Build Command | `npm run build:demo` |
| Output Directory | `dist` |
| Environment Variables | Ninguna |

`vercel.json` proporciona los comandos, la carpeta de salida, la reescritura SPA y los encabezados. El modo `demo` fuerza el acceso de demostración y excluye las variables `VITE_*` del entorno del cliente. Pulsa **Deploy** y abre el dominio asignado. En una sesión nueva, comprueba los tres accesos desde la raíz. Tras entrar como administrador, abre y recarga `/ventas?vista=estadisticas` y comprueba la carta en `/menu`. [Configuración del proyecto](https://vercel.com/docs/project-configuration/project-settings) · [Vite en Vercel](https://vercel.com/docs/frameworks/frontend/vite)

Cloudflare Pages Free puede servir el mismo `dist` con su fallback SPA y límites de 500 compilaciones mensuales y 25 MiB por archivo. Para usarlo, traduce los encabezados de `vercel.json` a un archivo `_headers` de la salida estática. [Límites de Cloudflare Pages](https://developers.cloudflare.com/pages/platform/limits/) · [Entrega de Cloudflare Pages](https://developers.cloudflare.com/pages/configuration/serving-pages/)

Render Free y MongoDB Atlas Free se evaluaron para un futuro servicio conectado con datos exclusivamente sintéticos. Render suspende el proceso tras 15 minutos de inactividad, asigna 750 horas gratuitas al mes por espacio y usa disco efímero. Atlas Free ejecuta un replica set de tres nodos, tiene 0,5 GB para datos e índices, limita la transferencia y pausa clústeres inactivos. La combinación añade arranques en frío y cuotas compartidas, y no está garantizada para una operación comercial. La demo estática evita consumir ambos servicios. [Render Free](https://render.com/docs/free) · [Límites de Atlas Free](https://www.mongodb.com/docs/atlas/reference/free-shared-limitations/)

Para evaluar una futura instalación conectada, configura el backend con `npm ci`, inicio `node src/app.js`, comprobación `/ping` y las siguientes variables.

| Variable | Configuración |
|---|---|
| `NODE_ENV` | `production` para cookies de sesión seguras |
| `PORT` / `HOST` | Puerto asignado por la plataforma y escucha `0.0.0.0` en el alojamiento |
| `FRONTEND_ORIGIN` | Origen HTTPS exacto del frontend conectado |
| `JWT_SECRET` | Secreto privado aleatorio del backend |
| `MONGOURI` | URI privada a un replica set dedicado, con el usuario limitado a su base |
| `VITE_API_URL` | Base pública HTTPS de la API terminada en `/api` |
| `VITE_DEMO_ONLY` | `false` en el frontend conectado |

El frontend conectado y su backend deben compartir sitio HTTPS o usar una pasarela del mismo origen para que funcione la cookie `SameSite=Strict`. Usa un origen independiente para el portfolio y reserva su configuración de Vercel para la publicación estática. Si se evalúa Atlas, autoriza únicamente el acceso de red necesario desde el servicio de backend.

## Comprobaciones y capturas

```powershell
npm run lint
npm run build
npm run test:demo
$env:PORTFOLIO_CAPTURES = '1'
npm run test:demo
Remove-Item Env:PORTFOLIO_CAPTURES
```

La prueba de navegador levanta la demo de loopback y usa un perfil temporal de Chrome. Las capturas se escriben en `frontend/portfolio/`, que se ignora en Git. La suite del backend y el recorrido E2E conectado usan las instrucciones de la guía de automatización. Para redirigir las capturas del recorrido conectado, configura `E2E_CAPTURE_DIR` con un directorio temporal antes de ejecutar `npm run test:e2e`. [Auditoría final](PHASE_8_AUDIT.md)
