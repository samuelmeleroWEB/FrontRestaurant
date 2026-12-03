import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { build, preview } from 'vite';
import { activate, key, startChrome } from './chrome.mjs';
import { until } from './e2e-environment.mjs';

const captures = new URL('../portfolio/', import.meta.url);
const widths = [320, 375, 768, 1024, 1440, 1920];
const routes = [
  ['/', 'Inicio'], ['/mesas', 'Mesas'], ['/mesas/mesa-2', 'Mesas'],
  ['/menu', 'Menú'], ['/categorias', 'Categorías'], ['/mesas/administrar', 'Administrar mesas'],
  ['/ventas', 'Historial de ventas'], ['/ventas?vista=estadisticas', 'Estadísticas de ventas'],
  ['/empleados', 'Empleados'], ['/configuracion', 'Configuración'],
  ['/perfil', 'Mi perfil'], ['/pedidos/listos', 'Listos para servir'], ['/cocina', 'Cocina'],
];

async function heading(page, text) {
  try {
    await until('Encabezado disponible: ' + text, () => page.evaluate(text =>
      document.querySelector('main h1')?.textContent.trim().toLowerCase().includes(text.toLowerCase()), text).catch(() => false));
  } catch (error) {
    const visible = await page.evaluate(() => [location.pathname, document.querySelector('main h1')?.textContent]);
    throw new Error(error.message + ' · ' + JSON.stringify(visible), { cause: error });
  }
  await until('Pantalla sin carga inicial: ' + text, () => page.evaluate(() =>
    !document.querySelector('main [aria-busy=true]')).catch(() => false));
}

async function navigate(page, base, path, title) {
  await page.command('Page.navigate', { url: base + path });
  await until('URL actualizada: ' + path, () => page.evaluate(url => location.href === url, base + path).catch(() => false));
  await heading(page, title);
}

async function selectRole(page, role) {
  await page.evaluate(role => {
    const select = document.querySelector('[aria-label="Perfil de demostración"]');
    const old = select.value;
    select.value = role;
    if (old !== role) select.dispatchEvent(new Event('change', { bubbles: true }));
  }, role);
}

async function capture(page, name) {
  if (process.env.PORTFOLIO_CAPTURES !== '1') return;
  await page.evaluate(async () => {
    document.activeElement?.blur();
    window.scrollTo({ top: 0, behavior: 'instant' });
    await document.fonts.ready;
    await Promise.all([...document.images].filter(image => image.getBoundingClientRect().top < innerHeight)
      .map(image => image.decode().catch(() => {})));
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  });
  const { data } = await page.command('Page.captureScreenshot', { format: 'png' });
  await mkdir(captures, { recursive: true });
  await writeFile(new URL(name + '.png', captures), Buffer.from(data, 'base64'));
}

async function overflow(page, width, path) {
  const sizes = await page.evaluate(() => ({
    viewport: innerWidth, screen: document.documentElement.clientWidth, page: document.documentElement.scrollWidth,
  }));
  assert.equal(sizes.viewport, width, path);
  assert.ok(sizes.page <= sizes.screen + 1, JSON.stringify({ width, path, ...sizes }));
}

async function setViewport(page, width, height) {
  const landscape = width > height;
  await page.command('Emulation.setDeviceMetricsOverride', {
    width, height, deviceScaleFactor: 1, mobile: width < 768,
    screenOrientation: { type: landscape ? 'landscapePrimary' : 'portraitPrimary', angle: landscape ? 90 : 0 },
  });
  await page.command('Emulation.setTouchEmulationEnabled', { enabled: width < 768 });
  assert.deepEqual(await page.evaluate(() => [innerWidth, innerHeight, matchMedia('(orientation: landscape)').matches]),
    [width, height, landscape]);
}

async function responsiveFeature(page, selector, name, check) {
  for (const width of widths) {
    for (const height of [Math.max(800, width + 80), Math.min(900, width - 80)]) {
      await setViewport(page, width, height);
      const context = `${name} · ${width} × ${height} px`;
      await overflow(page, width, context);
      const result = await page.evaluate(selector => {
        const element = document.querySelector(selector);
        if (!element) return null;
        const box = element.getBoundingClientRect();
        return {
          horizontal: box.width > 0 && box.left >= -1 && box.right <= innerWidth + 1 &&
            element.scrollWidth <= element.clientWidth + 1,
          vertical: !element.matches('dialog') || (box.top >= -1 && box.bottom <= innerHeight + 1),
          focus: !element.matches('dialog') || element.contains(document.activeElement),
        };
      }, selector);
      assert.deepEqual(result, { horizontal: true, vertical: true, focus: true }, context);
      await check?.(width, context);
    }
  }
}

test('Maison Granate en Chrome: perfiles, venta, aislamiento, persistencia, reinicio y responsive', { timeout: 240_000 }, async t => {
  const root = fileURLToPath(new URL('../', import.meta.url));
  const output = await mkdtemp(join(tmpdir(), 'restaurant-demo-'));
  t.after(() => rm(output, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
  const config = { root, mode: 'demo', build: { outDir: output } };
  await build({ ...config, logLevel: 'error' });
  const hosting = JSON.parse(await readFile(new URL('../vercel.json', import.meta.url), 'utf8'));
  const headers = Object.fromEntries(hosting.headers[0].headers.map(({ key, value }) => [key, value]));
  const server = await preview({
    ...config, preview: { host: '127.0.0.1', port: 0, headers },
  });
  t.after(() => new Promise(resolve => server.httpServer.close(resolve)));
  const base = server.resolvedUrls.local[0].replace(/\/$/, '');
  const browser = await startChrome(t);
  const page = await browser.page(1440, false);
  const requests = [];
  page.onEvent(({ method, params }) => {
    if (method === 'Network.requestWillBeSent' && /^https?:/.test(params.request.url)) requests.push(params.request.url);
    if (method === 'Page.javascriptDialogOpening') void page.command('Page.handleJavaScriptDialog', { accept: true });
  });
  await page.command('Network.enable');
  await page.command('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  await page.command('Page.navigate', { url: base + '/' });
  await heading(page, 'Maison Granate');
  assert.equal(await page.evaluate(() => location.pathname), '/login');
  assert.equal(await page.evaluate(() => document.title), 'Restaurant Manager');
  const icon = await fetch(base + '/favicon.svg');
  assert.ok(icon.ok && icon.headers.get('content-type').includes('svg'));
  assert.match(icon.headers.get('content-security-policy'), /connect-src 'none'/);
  await capture(page, '01-acceso');
  assert.equal(await page.evaluate(() => document.querySelectorAll('input[type=password]').length), 0);
  await key(page, 'Tab');
  assert.equal(await page.evaluate(() => document.activeElement?.textContent), 'Explorar como administrador');
  assert.notEqual(await page.evaluate(() => getComputedStyle(document.activeElement).outlineStyle), 'none');
  await key(page, 'Enter');
  await heading(page, 'Inicio');
  await capture(page, '02-dashboard');
  await navigate(page, base, '/mesas/mesa-14', 'Mesas');
  await activate(page, 'main button', 'Ver comanda');
  await until('Importes históricos de la mesa 14', () => page.evaluate(() => {
    const text = document.querySelector('dialog[open]')?.textContent ?? '';
    return ['23,00', '47,80', '9,80', '80,60'].every(amount => text.includes(amount)) && !/NaN|undefined/.test(text);
  }));
  await activate(page, 'dialog[open] button', 'Cerrar detalle');
  await navigate(page, base, '/mesas', 'Mesas');
  await capture(page, '03-plano-mesas');
  await navigate(page, base, '/menu', 'Menú');
  assert.equal(await page.evaluate(() => document.querySelectorAll('main img[src^="/maison-granate/"]').length), 40);
  const images = await page.evaluate(() => Promise.all(Array.from({ length: 40 }, async (_, index) => {
    const image = new Image();
    image.src = '/maison-granate/' + (index + 1) + '.webp';
    await image.decode();
    return [image.naturalWidth, image.naturalHeight];
  })));
  assert.ok(images.every(([width, height]) => width === 640 && height === 426));
  await capture(page, '04-carta');
  await navigate(page, base, '/empleados', 'Empleados');
  await until('Directorio con 12 empleados', () => page.evaluate(() => document.body.textContent.includes('12 de 12 empleados')));
  await capture(page, '09-empleados');

  await selectRole(page, 'camarero');
  await heading(page, 'Mesas');
  await activate(page, 'main a', 'Mesa 1, 2 plazas, libre');
  await activate(page, 'main button', 'Abrir mesa');
  await activate(page, 'dialog[open] button', 'Abrir mesa');
  const second = await browser.page(375, true);
  await second.command('Page.bringToFront');
  await navigate(second, base, '/login', 'Maison Granate');
  await capture(second, '10-acceso-movil');
  await activate(second, 'main button', 'Explorar como camarero', true);
  await heading(second, 'Mesas');
  assert.equal(await second.evaluate(() => !!document.querySelector('a[aria-label="Mesa 1, 2 plazas, libre"]')), true);
  await capture(second, '11-mesas-movil');

  await page.command('Page.bringToFront');
  await activate(page, 'main button', 'Nueva comanda');
  await activate(page, 'dialog[open] button', 'Añadir Croquetas de jamón ibérico');
  await capture(page, '05-tpv-comanda');
  await activate(page, 'dialog[open] button', 'Enviar a cocina');
  await until('Comanda creada con precio del catálogo', () => page.evaluate(() =>
    document.querySelector('main').textContent.includes('Comanda creada. Total confirmado: 9,80')));
  await selectRole(page, 'cocina');
  await heading(page, 'Cocina');
  const start = await until('Plato de la nueva comanda en cocina', () => page.evaluate(() =>
    [...document.querySelectorAll('main button')].map(button => button.getAttribute('aria-label'))
      .find(label => label?.startsWith('Iniciar Croquetas de jamón ibérico, Mesa 1,'))));
  await capture(page, '06-cocina');
  await page.evaluate(() => { document.documentElement.dataset.beforeReload = 'true'; });
  await page.command('Page.reload');
  await until('La recarga conserva el perfil de cocina', () => page.evaluate(() =>
    !document.documentElement.dataset.beforeReload &&
    document.querySelector('[aria-label="Perfil de demostración"]')?.value === 'cocina').catch(() => false));
  await activate(page, 'main button', start);
  await activate(page, 'main button', start.replace('Iniciar', 'Marcar listo'));
  await until('La preparación finaliza', () => page.evaluate(() => document.querySelector('main').textContent.includes('Pedido listo.')));
  await navigate(page, base, '/empleados', 'Acceso denegado');
  await selectRole(page, 'camarero');
  await navigate(page, base, '/pedidos/listos', 'Listos para servir');
  await until('Mesa 1 lista para servir', () => page.evaluate(() => {
    const title = [...document.querySelectorAll('main h2')].find(el => el.textContent.trim() === 'Mesa 1');
    const card = title?.parentElement.parentElement.parentElement;
    card?.setAttribute('data-demo-e2e-card', '');
    return Boolean(card);
  }));
  await activate(page, '[data-demo-e2e-card] button', 'Marcar como servido');
  await navigate(page, base, '/mesas/mesa-1', 'Mesas');
  await activate(page, 'main button', 'Ver cuenta interna');
  await activate(page, 'dialog[open] button', 'Cobrar y cerrar');
  await until('Cobro simulado y mesa liberada', () => page.evaluate(() =>
    document.querySelector('dialog[open]')?.textContent.includes('Mesa cerrada y liberada')));
  await capture(page, '07-cobro');
  await activate(page, 'dialog[open] button', 'Cerrar cuenta');
  await until('El plano vuelve a mostrar la mesa libre', () => page.evaluate(() =>
    !!document.querySelector('a[aria-label="Mesa 1, 2 plazas, libre"]')));
  await selectRole(page, 'admin');
  await navigate(page, base, '/ventas', 'Historial de ventas');
  await until('Venta disponible en el historial', () => page.evaluate(() =>
    document.querySelector('main').textContent.includes('9,80')));
  await capture(page, '08a-historial');
  await navigate(page, base, '/ventas?vista=estadisticas', 'Estadísticas de ventas');
  await until('Distribución de pagos del período', () => page.evaluate(() => {
    const panel = document.querySelector('#payment-distribution')?.parentElement;
    return panel?.querySelectorAll('li').length === 2;
  }));
  assert.equal(await page.evaluate(() => document.querySelector('main [role="alert"]')?.textContent ?? ''), '');
  await capture(page, '08b-estadisticas');
  await activate(page, '[data-demo-controls] button', 'Reiniciar demo');
  await heading(page, 'Inicio');
  await navigate(page, base, '/ventas', 'Historial de ventas');
  assert.equal(await page.evaluate(() => document.querySelector('main').textContent.includes('9,80')), false);
  assert.ok(requests.every(url => url.startsWith(base + '/') && !new URL(url).pathname.startsWith('/api/')),
    'La publicación estática no llama a API ni a dominios externos');

  await activate(second, '[data-demo-controls] button', 'Salir', true);
  await heading(second, 'Maison Granate');
  await activate(second, 'main button', 'Explorar como cocinero', true);
  await heading(second, 'Cocina');
  await capture(second, '12-cocina-movil');
  await selectRole(second, 'admin');
  await navigate(second, base, '/menu', 'Menú');
  await capture(second, '13-carta-movil');
  await second.close();

  for (const [width, height] of widths.flatMap(width => [
    [width, Math.max(800, width + 80)], [width, Math.min(900, width - 80)],
  ])) {
    await setViewport(page, width, height);
    for (const [path, title] of routes) {
      await navigate(page, base, path, title);
      await overflow(page, width, path);
      assert.equal(await page.evaluate(() => [...document.querySelectorAll('main [role="alert"]')]
        .map(alert => alert.textContent.trim()).filter(Boolean).join(' | ')), '', path);
    }
    await activate(page, '[data-demo-controls] button', 'Salir');
    await heading(page, 'Maison Granate');
    await overflow(page, width, '/login');
    await activate(page, 'main button', 'Explorar como administrador');
    await heading(page, 'Inicio');
  }

  const guide = '[aria-label="Tutorial de servicio"]';
  const step = number => until(`Paso ${number} del tutorial`, () => page.evaluate((guide, number) =>
    document.querySelector(guide)?.textContent.includes(`Paso ${number} de 6`), guide, number));
  await activate(page, '[data-demo-controls] button', 'Tutorial');
  await step(1);
  await activate(page, guide + ' button', 'Omitir tutorial');
  assert.equal(await page.evaluate(() => document.activeElement?.textContent), 'Tutorial');
  await activate(page, '[data-demo-controls] button', 'Tutorial');
  await activate(page, guide + ' button', 'Reiniciar tutorial');
  await step(1);
  await responsiveFeature(page, guide, 'Tutorial');
  await setViewport(page, 1440, 1000);
  await capture(page, '14-tutorial');
  await activate(page, 'main button', 'Abrir mesa');
  await activate(page, 'dialog[open] button', 'Abrir mesa');
  await step(2);
  await activate(page, 'main button', 'Nueva comanda');
  await activate(page, 'dialog[open] button', 'Añadir Croquetas de jamón ibérico');
  await activate(page, 'dialog[open] button', 'Añadir Agua mineral');
  for (const [label, notes] of [['Observaciones generales', 'Alergia a frutos secos'],
    ['Observación de Croquetas de jamón ibérico', 'Sin cebolla']]) {
    assert.ok(await page.evaluate(label => {
      const field = [...document.querySelectorAll('dialog[open] textarea')]
        .find(field => field.labels[0]?.textContent.trim() === label);
      field?.focus();
      return field && document.activeElement === field;
    }, label));
    await page.command('Input.insertText', { text: notes });
  }
  const composer = 'dialog[open]:has(#order-summary)';
  await page.evaluate(() => document.querySelector('dialog[open] button[type=submit]').focus());
  await responsiveFeature(page, composer, 'TPV y observaciones', async (width, context) => {
    if (width < 900 && await page.evaluate(() =>
      document.querySelector('button[aria-controls="order-summary"]').getAttribute('aria-expanded') === 'false')) {
      await activate(page, 'dialog[open] button', 'Ver resumen', width < 768);
      await until(`Foco en el resumen · ${context}`, () =>
        page.evaluate(() => document.activeElement?.id === 'order-summary-title'));
    }
    assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('#order-summary textarea')]
      .filter(field => field.getClientRects().length).map(field => field.value)),
    ['Sin cebolla', '', 'Alergia a frutos secos'], context);
  });
  await setViewport(page, 1440, 1000);
  await capture(page, '15-comanda-mixta-observaciones');
  await activate(page, 'dialog[open] button', 'Enviar a cocina');
  await step(3);
  await activate(page, guide + ' button', 'Cambiar a cocinero');
  const tutorialDish = await until('Plato del tutorial en cocina', () => page.evaluate(() =>
    [...document.querySelectorAll('main button')].map(button => button.getAttribute('aria-label'))
      .find(label => label?.startsWith('Iniciar Croquetas de jamón ibérico, Mesa 1,'))));
  const ticket = await page.evaluate(label => [...document.querySelectorAll('main button')]
    .find(button => button.getAttribute('aria-label') === label).closest('article').textContent, tutorialDish);
  assert.match(ticket, /Alergia a frutos secos/);
  assert.match(ticket, /Sin cebolla/);
  assert.doesNotMatch(ticket, /Agua mineral/);
  await activate(page, 'main button', tutorialDish);
  await activate(page, 'main button', tutorialDish.replace('Iniciar', 'Marcar listo'));
  await step(4);
  await activate(page, guide + ' button', 'Cambiar a camarero');
  await page.command('Emulation.setDeviceMetricsOverride', {
    width: 375, height: 900, deviceScaleFactor: 1, mobile: true,
  });
  await page.command('Emulation.setTouchEmulationEnabled', { enabled: true });
  await activate(page, 'main button', 'Ver comanda', true);
  await responsiveFeature(page, 'dialog[open]', 'Servicio de comanda mixta', async (_, context) => {
    assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('dialog[open] button[aria-label^="Confirmar servicio"]')]
      .map(button => button.getAttribute('aria-label')).sort()),
    ['Confirmar servicio de Agua mineral', 'Confirmar servicio de Croquetas de jamón ibérico'], context);
  });
  await setViewport(page, 375, 800);
  await capture(page, '16-servicio-mixto-movil');
  await activate(page, 'dialog[open] button', 'Confirmar servicio de Agua mineral', true);
  await activate(page, 'dialog[open] button', 'Confirmar servicio de Croquetas de jamón ibérico', true);
  await activate(page, 'dialog[open] button', 'Cerrar detalle', true);
  await step(5);
  await activate(page, guide + ' button', 'Cambiar a administrador');
  await activate(page, 'main button', 'Ver cuenta interna');
  await activate(page, 'dialog[open] button', 'Cobrar y cerrar');
  await activate(page, 'dialog[open] button', 'Cerrar cuenta');
  await step(6);
  await activate(page, guide + ' button', 'Ver ventas');
  await heading(page, 'Historial de ventas');
  assert.match(await page.evaluate(() => document.querySelector('main').textContent), /12,40/);
  await activate(page, guide + ' button', 'Cerrar tutorial');
  assert.equal(await page.evaluate(guide => document.querySelector(guide), guide), null);
});
