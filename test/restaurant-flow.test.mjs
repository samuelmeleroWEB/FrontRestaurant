import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { before, test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { activate, key, startChrome } from './chrome.mjs';
import { startEnvironment, until } from './e2e-environment.mjs';

const tableNumber = 904;
const dish = 'Crema de calabaza (demo)';
const unitMinor = 550;
const totalMinor = 1100;
const totalLabel = '11,00 USD';
const normalize = text => text.replace(/\s+/g, ' ').trim();
const auditWidths = [320, 375, 768, 1024, 1440, 1920];
const captureDirectory = process.env.E2E_CAPTURE_DIR ?? fileURLToPath(new URL('../docs/captures/', import.meta.url));

async function saveCapture(name, data) {
  await mkdir(captureDirectory, { recursive: true });
  await writeFile(resolve(captureDirectory, name), Buffer.from(data, 'base64'));
}

let environment;
let chrome;
const pageEnvironments = new WeakMap();
before(async suite => {
  environment = await startEnvironment(suite);
  chrome = await startChrome(suite);
}, { timeout: 60_000 });

function expectText(page, selector, text) {
  return until(`Texto «${text}» en ${selector}`, () => page.evaluate((selector, text) =>
    [...document.querySelectorAll(selector)].some(element =>
      element.textContent.replace(/\s+/g, ' ').trim() === text), selector, text));
}

function expectFocus(page, selector) {
  return until(`Foco en ${selector}`, () => page.evaluate(selector =>
    document.activeElement?.matches(selector), selector));
}

async function login(page, role, target = environment) {
  pageEnvironments.set(page, target);
  await page.command('Page.navigate', { url: target.origin + '/' });
  await until('La entrada privada redirige al formulario de acceso', () =>
    page.evaluate(() => location.pathname === '/login' && !!document.querySelector('#login-email')));
  await expectFocus(page, '#login-email');
  await page.command('Input.insertText', { text: `fixture-${role}@example.test` });
  await key(page, 'Tab');
  await expectFocus(page, '#login-password');
  await page.command('Input.insertText', { text: target.passwords[role] });
  await activate(page, 'button', 'Entrar');
  const label = { admin: 'Administración', camarero: 'Camarero', cocina: 'Cocina' }[role];
  await until(`Sesión de ${label}`, async () => {
    const { error, active } = await page.evaluate(() => ({
      error: document.querySelector('main form:has(#login-email)')?.parentElement
        .querySelector('[role=alert]')?.textContent.trim(),
      active: document.querySelector('aside a[href="/perfil"] p:last-child')?.textContent.trim(),
    }));
    assert.ok(!error, error);
    return active === label;
  });
}

async function openNavigation(page) {
  if (await page.evaluate(() => !!document.querySelector('aside button[aria-label="Abrir menú"]'))) {
    await activate(page, 'aside button', 'Abrir menú', true);
  }
}

function request(page, path, method = 'GET', body, target = pageEnvironments.get(page) ?? environment) {
  return page.evaluate(async (url, method, body) => {
    const options = { method, credentials: 'include', headers: {} };
    if (method !== 'GET') {
      const session = await fetch(url.replace(/\/api\/.*$/, '/api/auth/verify'), { credentials: 'include' });
      options.headers['X-CSRF-Token'] = (await session.json()).csrfToken;
      options.headers['Content-Type'] = 'application/json';
      options.body = JSON.stringify(body ?? {});
    }
    const response = await fetch(url, options);
    return { status: response.status, data: await response.json() };
  }, target.api + path, method, body);
}

function expectError(result, status, code) {
  assert.equal(result.status, status);
  assert.equal(result.data.code, code);
  assert.ok(result.data.message?.trim());
}

test('API real conserva observaciones y permite servir bebidas antes que los platos', { timeout: 75_000 }, async t => {
  const isolated = await startEnvironment(t);
  const [admin, waiter, kitchen] = await Promise.all(['admin', 'camarero', 'cocina'].map(() => chrome.page(1440, false)));
  t.after(() => Promise.all([admin, waiter, kitchen].map(page => page.close())));
  for (const [page, role] of [[admin, 'admin'], [waiter, 'camarero'], [kitchen, 'cocina']]) await login(page, role, isolated);
  const { data: products } = await request(admin, '/products');
  const base = products.find(product => product.name === dish);
  const createProduct = async (name, requiresKitchen) => {
    const result = await request(admin, '/products', 'POST', { name, price: 4.25, category: base.category._id, requiresKitchen });
    assert.equal(result.status, 201);
    assert.equal(result.data.requiresKitchen, requiresKitchen);
    return result.data._id;
  };
  const soda = await createProduct('Refresco sintético', false);
  const cocktail = await createProduct('Cóctel sintético', true);
  assert.deepEqual((await request(admin, '/products')).data.filter(product => [soda, cocktail].includes(product._id))
    .map(product => [product._id, product.requiresKitchen]).sort(), [[soda, false], [cocktail, true]].sort());
  const tables = (await request(waiter, '/tables')).data;
  const open = async (number, items) => {
    const createdTable = await request(admin, '/tables', 'POST', { number, capacity: 2 });
    assert.equal(createdTable.status, 201);
    assert.ok(!tables.some(table => table._id === createdTable.data._id));
    const table = createdTable.data._id;
    const opening = await request(waiter, `/tables/${table}/opening`, 'POST');
    assert.equal(opening.status, 201);
    const result = await request(waiter, '/orders', 'POST', { table, opening: opening.data.opening._id,
      notes: ' Alergia a frutos secos ', items });
    assert.equal(result.status, 201);
    return result.data.order;
  };
  const mixed = await open(991, [
    { product: cocktail, quantity: 1, notes: 'Sin hielo' },
    { product: soda, quantity: 2, notes: 'Con limón' },
  ]);
  const drinks = await open(992, [{ product: soda, quantity: 1 }]);
  assert.equal(drinks.status, 'listo');
  const drinksPath = '/orders/' + drinks._id;
  const payment = { method: 'cash', accountRevision: 0, idempotencyKey: crypto.randomUUID() };
  assert.equal((await request(waiter, drinksPath + '/account')).data.canRegisterPayment, false);
  expectError(await request(waiter, drinksPath + '/payment', 'POST', payment), 409, 'ORDER_DIRECT_SERVICE_PENDING');
  assert.deepEqual(mixed.items.map(item => item.lineTotalMinor), [425, 850]);
  const path = '/orders/' + mixed._id;
  const [prepared, direct] = mixed.items;
  const line = id => path + '/items/' + id + '/status';
  const serve = (page, id) => request(page, path + '/items/' + id + '/serve', 'PATCH', {});
  const edit = (revision, notes) => request(waiter, path, 'PATCH', { revision, items: [
    { lineId: prepared._id, quantity: 1, notes: 'Sin hielo ni fruta' },
    { lineId: direct._id, quantity: 2, notes },
  ] });
  assert.equal((await edit(0, 'Con limón')).status, 200);
  const queue = (await request(kitchen, '/orders/kitchen')).data.orders;
  const ticket = queue.find(order => order._id === mixed._id);
  assert.equal(ticket.notes, 'Alergia a frutos secos');
  assert.deepEqual(ticket.items.map(({ notes }) => notes), ['Sin hielo ni fruta']);
  assert.equal(ticket.items[0].lineTotalMinor, undefined);
  assert.ok(!queue.some(order => order._id === drinks._id));
  assert.ok((await request(waiter, '/orders/ready')).data.orders.some(order => order._id === mixed._id));
  expectError(await request(kitchen, line(direct._id), 'PATCH', { status: 'cocinando' }), 409, 'ORDER_LINE_STATUS_CONFLICT');
  expectError(await serve(kitchen, prepared._id), 403, 'FORBIDDEN');
  expectError(await serve(waiter, prepared._id), 409, 'ORDER_LINE_STATUS_CONFLICT');
  const partial = await serve(waiter, direct._id);
  assert.equal(partial.status, 200);
  assert.equal(partial.data.status, 'pendiente');
  assert.ok(partial.data.items[1].servedAt);
  expectError(await edit(1, 'Sin limón'), 409, 'ORDER_LINE_LOCKED');
  assert.equal((await request(kitchen, line(prepared._id), 'PATCH', { status: 'cocinando' })).status, 200);
  expectError(await edit(1, 'Con limón'), 409, 'ORDER_STATUS_CONFLICT');
  assert.equal((await request(kitchen, line(prepared._id), 'PATCH', { status: 'listo' })).data.status, 'listo');
  assert.equal((await serve(waiter, prepared._id)).data.status, 'servido');
  assert.equal((await request(waiter, drinksPath + '/status', 'PATCH', { status: 'servido' })).data.status, 'servido');
  const closed = await request(waiter, drinksPath + '/payment', 'POST', payment);
  assert.equal(closed.status, 201);
  assert.equal(closed.data.sale.amountMinor, 425);
  assert.ok((await request(admin, '/sales')).data.sales.some(sale => sale._id === closed.data.sale._id && sale.amountMinor === 425));
});

async function select(page, selector, value, prefix = false) {
  await until(`Opción «${value}» en ${selector}`, () => page.evaluate((selector, value, prefix) => {
    const input = document.querySelector(selector);
    const option = [...(input?.options ?? [])].find(option =>
      prefix ? option.textContent.startsWith(value) : option.value === value);
    if (!option || input.disabled) return false;
    input.value = option.value;
    input.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  }, selector, value, prefix));
}

async function viewport(page, width) {
  const { inner, scroll } = await page.evaluate(() => ({
    inner: innerWidth, scroll: document.documentElement.scrollWidth,
  }));
  assert.equal(inner, width, 'Ancho real del viewport');
  assert.ok(scroll <= width, `Desbordamiento horizontal en ${width} px (${scroll} px)`);
}

test('fase 2 conserva el servicio por rol y la geometría del dashboard en Chrome', { timeout: 100_000 }, async t => {
  const isolated = await startEnvironment(t);
  const capture = async (page, screen, width) => {
    if (process.env.PHASE2_CAPTURE !== '1' || ![375, 1440].includes(width)) return;
    await page.evaluate(() => window.scrollTo(0, 0));
    const fullPage = screen === 'dashboard';
    const { cssContentSize } = fullPage ? await page.command('Page.getLayoutMetrics') : {};
    const png = await page.command('Page.captureScreenshot', {
      format: 'png',
      ...(fullPage && { captureBeyondViewport: true,
        clip: { x: 0, y: 0, width, height: cssContentSize.height, scale: 1 } }),
    });
    await saveCapture(`fase-2-${screen}-${width}.png`, png.data);
  };
  const resize = async (page, width) => {
    const mobile = width < 768;
    await page.command('Emulation.setDeviceMetricsOverride', {
      width, height: mobile ? 800 : 1000, deviceScaleFactor: 1, mobile,
    });
    await page.command('Emulation.setTouchEmulationEnabled', { enabled: mobile });
  };
  const admin = await chrome.page(375, true);
  t.after(() => admin.close());
  await admin.command('Page.navigate', { url: isolated.origin + '/login' });
  await expectText(admin, 'h1', 'Iniciar sesión');
  await until('Fotografía local del login', () => admin.evaluate(() =>
    document.querySelector('figure img').naturalWidth > 0));
  for (const width of auditWidths) {
    await resize(admin, width);
    await viewport(admin, width);
    await capture(admin, 'login', width);
  }
  await resize(admin, 375);
  await admin.evaluate(() => document.querySelector('#login-email').focus());
  await key(admin, 'Tab');
  await expectFocus(admin, '#login-password');
  await key(admin, 'Tab');
  await expectFocus(admin, 'button[aria-label="Mostrar contraseña"]:focus-visible');
  await key(admin, 'Enter');
  assert.ok(await admin.evaluate(() => document.querySelector('#login-password').type === 'text'));
  await activate(admin, 'button', 'Ocultar contraseña', true);
  assert.ok(await admin.evaluate(() => document.querySelector('#login-password').type === 'password'));
  await admin.evaluate(() => {
    document.querySelector('#login-email').value = 'invalido@example.test';
    document.querySelector('#login-password').value = 'valor-de-prueba-sin-cuenta';
  });
  await activate(admin, 'button', 'Entrar', true);
  await until('Error de autenticación visible', () => admin.evaluate(() =>
    document.querySelector('main [role=alert]').textContent.trim()));
  await login(admin, 'admin', isolated);
  const indicators = await request(admin, '/indicators', 'GET', undefined, isolated);
  assert.equal(indicators.status, 200);
  await admin.command('Network.enable');
  await admin.command('Network.emulateNetworkConditions', {
    offline: false, latency: 550, downloadThroughput: 62_500, uploadThroughput: 31_250,
  });
  const geometry = () => admin.evaluate(() => [...document.querySelectorAll(
    'main > header, [aria-labelledby="restaurant-indicators"] dl, [aria-labelledby="daily-sales"], ' +
    '[aria-labelledby="top-products"], [data-status="pendiente"] h3'
  )].map(element => {
    const { x, y, width, height } = element.getBoundingClientRect();
    return [x, y + scrollY, width, height];
  }));
  await admin.evaluate(() => {
    window.dashboardShifts = [];
    new PerformanceObserver(list => {
      for (const entry of list.getEntries()) {
        if (!entry.hadRecentInput) window.dashboardShifts.push(entry.value);
      }
    }).observe({ type: 'layout-shift' });
  });
  const shifts = [];
  for (const width of auditWidths) {
    await resize(admin, width);
    if (width === 375) await admin.command('Emulation.setEmulatedMedia', {
      features: [{ name: 'prefers-reduced-motion', value: 'reduce' }],
    });
    await admin.evaluate(() => { window.dashboardShifts.length = 0; });
    await activate(admin, 'main button', 'Actualizar pedidos e indicadores', width < 768);
    await expectText(admin, 'main [role=status]', 'Cargando indicadores…');
    await viewport(admin, width);
    const loading = await geometry();
    if (width === 375) {
      assert.equal(await admin.evaluate(() =>
        getComputedStyle(document.querySelector('[aria-labelledby="restaurant-indicators"] dl dd span')).animationName),
      'none');
      await admin.command('Emulation.setEmulatedMedia', { features: [] });
    }
    await until('Indicadores y comandas visibles', () => admin.evaluate(() =>
      document.querySelectorAll('[aria-labelledby="daily-sales"] button').length === 7 &&
      !document.querySelector('main [aria-busy=true]')));
    const loaded = await geometry();
    assert.equal(loaded.length, loading.length);
    const delta = Math.max(...loading.flatMap((rectangle, index) =>
      rectangle.map((value, dimension) => Math.abs(loaded[index][dimension] - value))));
    const layoutShift = await admin.evaluate(async () => {
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      return window.dashboardShifts.reduce((sum, value) => sum + value, 0);
    });
    shifts.push({ width, delta, layoutShift });
    await viewport(admin, width);
    await capture(admin, 'dashboard', width);
    const point = await admin.evaluate(() =>
      [...document.querySelectorAll('[aria-labelledby="daily-sales"] button')].at(-1).getAttribute('aria-label'));
    assert.ok(point.includes(indicators.data.sales.currency));
    await activate(admin, '[aria-labelledby="daily-sales"] button', point, width < 768);
    await expectText(admin, '[aria-labelledby="daily-sales"] span[aria-hidden=true]', normalize(point));
  }

  await resize(admin, 375);
  await select(admin, 'main form select', 'cancelado');
  await activate(admin, 'main button', 'Aplicar filtros', true);
  await expectText(admin, 'main .empty-state', 'No hay pedidos para estos filtros.');
  await admin.command('Fetch.enable', { patterns: [{ urlPattern: isolated.api + '/indicators' }] });
  let blockedIndicator;
  admin.onEvent(({ method, params }) => {
    if (method === 'Fetch.requestPaused') blockedIndicator = params.requestId;
  });
  await activate(admin, 'main button', 'Actualizar pedidos e indicadores', true);
  await until('Petición de indicadores interceptada en Chrome', () => blockedIndicator);
  await admin.command('Fetch.failRequest', { requestId: blockedIndicator, errorReason: 'Failed' });
  await expectText(admin, 'main [role=alert]', 'No se pudieron cargar los indicadores');
  await admin.command('Fetch.disable');
  admin.onEvent(undefined);

  for (const [role, title, accessible, unavailable] of [
    ['camarero', 'Servicio de sala', ['/mesas', '/pedidos/listos'], ['/cocina', '/ventas']],
    ['cocina', 'Servicio de cocina', ['/cocina'], ['/mesas', '/ventas', '/pedidos/listos']],
  ]) {
    const page = await chrome.page(320, true);
    t.after(() => page.close());
    await login(page, role, isolated);
    await expectText(page, 'main h1', title);
    await until(`Carga operativa para ${role}`, () => page.evaluate(() => !document.querySelector('main [aria-busy=true]')));
    for (const width of auditWidths) {
      await resize(page, width);
      await viewport(page, width);
    }
    for (const path of accessible) assert.ok(await page.evaluate(path => Boolean(document.querySelector(
      `aside a[href="${path}"]`)), path));
    for (const path of unavailable) assert.ok(await page.evaluate(path => !document.querySelector(
      `aside a[href="${path}"]`), path));
    assert.equal(await request(page, '/indicators', 'GET', undefined, isolated).then(response => response.status), 403);
  }
  if (process.env.PHASE2_CAPTURE === '1') t.diagnostic(JSON.stringify(shifts));
  for (const { width, delta, layoutShift } of shifts) {
    assert.ok(delta <= 8 && layoutShift <= 0.01,
      `Estabilidad del dashboard a ${width} px (${delta} px, desplazamiento acumulado ${layoutShift})`);
  }
});

async function openAndOrder(waiter, kitchen, click) {
  await click(waiter, 'aside a', 'Mesas');
  await expectFocus(waiter, 'main h1');
  const list = await request(waiter, '/tables');
  assert.equal(list.status, 200);
  const table = list.data.find(table => table.number === tableNumber);
  assert.equal(table?.status, 'libre');
  const path = '/tables/' + table._id;
  const openingPath = path + '/opening';
  await click(waiter, 'main a', `Mesa ${tableNumber}, 4 plazas, libre`);
  await expectFocus(waiter, '#selected-table');
  expectError(await request(kitchen, openingPath, 'POST'), 403, 'FORBIDDEN');
  expectError(await request(kitchen, '/orders', 'POST'), 403, 'FORBIDDEN');
  await click(waiter, 'main button', 'Abrir mesa');
  await expectText(waiter, 'dialog[open] h2', `Abrir mesa · Mesa ${tableNumber}`);
  await click(waiter, 'dialog[open] button', 'Abrir mesa');
  await expectText(waiter, 'main [role=status]', 'Mesa abierta.');
  const opened = await request(waiter, path);
  assert.equal(opened.data.status, 'ocupada');
  assert.ok(opened.data.opening?._id);

  await click(waiter, 'main button', 'Nueva comanda');
  await expectFocus(waiter, '#order-title');
  assert.equal(await waiter.evaluate(() =>
    document.querySelector('dialog[open] button[type=submit]').getAttribute('aria-disabled')), 'true');
  await click(waiter, 'dialog[open] button', `Añadir ${dish}`);
  if (await waiter.evaluate(() => matchMedia('(max-width: 899px)').matches)) {
    await click(waiter, 'dialog[open] button', 'Ver resumen');
    await expectFocus(waiter, '#order-summary-title');
  }
  await until('Cantidad de la línea accesible con teclado', () => waiter.evaluate(() => {
    const quantity = document.querySelector('dialog[open] input[type=number]');
    quantity?.focus();
    return document.activeElement === quantity;
  }));
  await key(waiter, 'ArrowUp');
  assert.equal(await waiter.evaluate(() => document.activeElement.value), '2');
  await expectText(waiter, 'dialog[open] output', totalLabel);
  await click(waiter, 'dialog[open] button', 'Enviar a cocina');
  await expectText(waiter, 'main [role=status]', `Comanda creada. Total confirmado: ${totalLabel}.`);
  const { data: current } = await request(waiter, path);
  assert.equal(current.opening._id, opened.data.opening._id);
  assert.match(current.opening.order, /^[a-f0-9]{24}$/);
  const orderPath = '/orders/' + current.opening.order;
  const order = await request(waiter, orderPath);
  assert.equal(order.status, 200);
  assert.equal(order.data.status, 'pendiente');
  assert.equal(order.data.totalMinor, totalMinor);
  const line = order.data.items[0];
  assert.equal(line.unitPriceMinor, unitMinor);
  assert.equal(line.quantity, 2);
  return { path, openingPath, orderPath, linePath: `${orderPath}/items/${line._id}/status`, id: current.opening.order };
}

async function prepareAndServe(waiter, kitchen, order, click) {
  expectError(await request(waiter, '/orders/kitchen'), 403, 'FORBIDDEN');
  expectError(await request(waiter, order.linePath, 'PATCH', { status: 'cocinando' }), 403, 'FORBIDDEN');
  expectError(await request(kitchen, '/orders/ready'), 403, 'FORBIDDEN');
  const serve = { status: 'servido' };
  expectError(await request(kitchen, order.orderPath + '/status', 'PATCH', serve), 403, 'FORBIDDEN');

  await click(kitchen, 'aside a', 'Cocina');
  await expectFocus(kitchen, 'main h1');
  const suffix = `${dish}, Mesa ${tableNumber}, pedido ${order.id.slice(-4)}`;
  await click(kitchen, 'main button', `Iniciar ${suffix}`);
  await expectText(kitchen, 'main [role=status]', 'Preparación iniciada.');
  await click(kitchen, 'main button', `Marcar listo ${suffix}`);
  await expectText(kitchen, 'main [role=status]', 'Pedido listo.');
  assert.equal((await request(waiter, order.orderPath)).data.status, 'listo');
  const readyLink = await until('Enlace a pedidos listos', () => waiter.evaluate(() =>
    document.querySelector('aside a[href="/pedidos/listos"]')?.getAttribute('aria-label')));
  await click(waiter, 'aside a', readyLink);
  await expectFocus(waiter, 'main h1');
  await until('Tarjeta de la mesa lista para servir', () => waiter.evaluate(number => {
    const card = [...document.querySelectorAll('main h2')].find(el => el.textContent.trim() === `Mesa ${number}`);
    if (!card || card.closest('[inert]')) return false;
    const wrapper = card.parentElement.parentElement.parentElement;
    wrapper.setAttribute('data-e2e-ready', '');
    return true;
  }, tableNumber));
  await click(waiter, '[data-e2e-ready] button', 'Marcar como servido');
  await expectText(waiter, 'main [role=status]', `Pedido ${order.id.slice(-4)} servido.`);
  assert.equal((await request(waiter, order.orderPath)).data.status, 'servido');
  expectError(await request(waiter, order.orderPath + '/status', 'PATCH', serve), 409, 'ORDER_STATUS_CONFLICT');
}

async function billAndPay(waiter, kitchen, order, click) {
  const accountPath = order.orderPath + '/account';
  const paymentPath = order.orderPath + '/payment';
  expectError(await request(kitchen, accountPath), 403, 'FORBIDDEN');
  expectError(await request(kitchen, paymentPath, 'POST'), 403, 'FORBIDDEN');
  await click(waiter, 'aside a', 'Mesas');
  await click(waiter, 'main a', tableLink(tableNumber, 4, 'ocupada'));
  await click(waiter, 'main button', 'Ver cuenta interna');
  await until('Foco inicial en Cerrar cuenta', () => waiter.evaluate(() =>
    document.activeElement?.textContent === 'Cerrar cuenta'));
  await expectText(waiter, 'dialog[open] h2', 'Cuenta interna');
  await expectText(waiter, 'dialog[open] strong', totalLabel);
  const account = await request(waiter, accountPath);
  assert.equal(account.status, 200);
  assert.equal(account.data.currency, 'USD');
  assert.equal(account.data.totalMinor, totalMinor);
  assert.equal(account.data.lines.length, 1);
  const [line] = account.data.lines;
  assert.equal(line.productName, dish);
  assert.equal(line.unitPriceMinor, unitMinor);
  assert.equal(line.lineTotalMinor, totalMinor);
  assert.equal(account.data.canRegisterPayment, true);

  const paymentPayloads = [];
  waiter.onEvent(({ method, params }) => {
    if (method === 'Network.requestWillBeSent' && params.request.url === pageEnvironments.get(waiter).api + paymentPath &&
        params.request.method === 'POST' && params.request.postData) {
      paymentPayloads.push(JSON.parse(params.request.postData));
    }
  });
  await waiter.command('Network.enable');
  await waiter.evaluate(() => {
    const submit = document.querySelector('dialog[open] button[type=submit]');
    submit.addEventListener('click', () => submit.click(), { once: true });
  });
  await click(waiter, 'dialog[open] button', 'Cobrar y cerrar');
  await expectText(waiter, 'dialog[open] strong', 'Venta registrada');
  await expectText(waiter, 'dialog[open] [role=status] span', 'Mesa cerrada y liberada');
  waiter.onEvent(undefined);
  assert.equal(paymentPayloads.length, 1, 'Dos pulsaciones rápidas envían una sola solicitud de cobro');
  const [paymentPayload] = paymentPayloads;
  assert.equal(paymentPayload.method, 'cash');

  const closed = await request(waiter, accountPath);
  assert.equal(closed.data.payment.amountMinor, totalMinor);
  assert.equal(closed.data.sale.amountMinor, totalMinor);
  const repeat = await request(waiter, paymentPath, 'POST', paymentPayload);
  assert.equal(repeat.status, 200);
  assert.equal(repeat.data.sale._id, closed.data.sale._id);
  await expectText(waiter, 'section[aria-labelledby=selected-table] span', 'Libre');
  await click(waiter, 'dialog[open] button', 'Cerrar cuenta');
  await expectFocus(waiter, 'section[aria-labelledby=selected-table] > button');
  const table = await request(waiter, order.path);
  assert.equal(table.data.status, 'libre');
  assert.ok(!table.data.opening);
  return closed.data.sale._id;
}

const tableLink = (number, capacity, state) => `Mesa ${number}, ${capacity} plazas, ${state}`;

async function navigatePhase4(page, target, path) {
  let loaded = false;
  page.onEvent(({ method }) => { if (method === 'Page.domContentEventFired') loaded = true; });
  try {
    const { errorText } = await page.command('Page.navigate', { url: target.origin + path });
    assert.equal(errorText, undefined);
    await until(`Documento cargado en ${path}`, () => loaded);
  } finally {
    page.onEvent(undefined);
  }
}

test('geometría del detalle de comanda con 550 ms de latencia', { timeout: 150_000 }, async t => {
  const waiter = await chrome.page(375, true);
  const admin = await chrome.page(1440, false);
  t.after(() => Promise.all([waiter.close(), admin.close()]));
  await Promise.all([login(waiter, 'camarero'), login(admin, 'admin')]);
  const { data: products } = await request(admin, '/products');
  const { status, data: product } = await request(admin, '/products', 'POST', {
    name: 'Bebida de prueba geométrica', price: 4.25, category: products[0].category._id, requiresKitchen: false,
  });
  assert.equal(status, 201);
  const cases = [];
  for (const count of [1, 8]) {
    const number = 980 + count;
    const table = await request(admin, '/tables', 'POST', { number, capacity: 2 });
    assert.equal(table.status, 201);
    const tablePath = '/tables/' + table.data._id;
    const opening = await request(waiter, tablePath + '/opening', 'POST');
    assert.equal(opening.status, 201);
    const created = await request(waiter, '/orders', 'POST', {
      table: table.data._id, opening: opening.data.opening._id,
      notes: 'Observaciones generales de prueba.',
      items: Array.from({ length: count }, (_, index) => ({
        product: product._id, quantity: 1, notes: `Observación de prueba para la línea ${index + 1}.`,
      })),
    });
    assert.equal(created.status, 201);
    const order = created.data.order;
    const orderPath = '/orders/' + order._id;
    assert.equal(order.items.length, count);
    for (const item of order.items) {
      assert.equal((await request(waiter, `${orderPath}/items/${item._id}/serve`, 'PATCH')).status, 200);
    }
    cases.push({ number, count, tablePath, orderPath });
  }
  await select(waiter, 'main select', 'servido');
  await waiter.command('Page.bringToFront');
  await activate(waiter, 'main form button', 'Aplicar filtros');
  await expectText(waiter, '[data-status=servido] h4 button', 'Mesa 981');
  await waiter.evaluate(() => document.fonts.ready.then(() => true));
  await waiter.command('Network.enable');
  const slow = { offline: false, latency: 550, downloadThroughput: 62_500, uploadThroughput: 31_250 };
  await waiter.command('Network.emulateNetworkConditions', slow);
  const responses = [];
  const captureResponse = ({ method, params }) => {
    if (method === 'Fetch.requestPaused') responses.push(params);
  };
  waiter.onEvent(captureResponse);
  await waiter.command('Fetch.enable', { patterns: cases.map(({ orderPath }) => ({
    urlPattern: environment.api + orderPath, requestStage: 'Response',
  })) });
  const takeResponse = () => until('Respuesta real del detalle', () => responses.shift());
  const resumeDetail = async () => {
    const { requestId } = await takeResponse();
    await waiter.command('Fetch.continueResponse', { requestId });
  };
  await waiter.command('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  const modal = 'dialog[open]:has(#order-detail-title)';
  const regions = { caja: '', cabecera: 'header', primera: '[class*=lines] > li', pie: 'footer',
    contenido: '[aria-busy]', ficha: 'section', metadatos: 'aside' };
  const measure = () => waiter.evaluate((modal, regions) => {
    const dialog = document.querySelector(modal);
    return Object.fromEntries(Object.entries(regions).map(([name, selector]) => {
      const { x, y, width, height } = (selector ? dialog.querySelector(selector) : dialog).getBoundingClientRect();
      return [name, [x, y, width, height]];
    }));
  }, modal, regions);
  const checkBounds = () => waiter.evaluate(modal => {
    const dialog = document.querySelector(modal);
    const { left, right, top, bottom } = dialog.getBoundingClientRect();
    return left >= -1 && right <= innerWidth + 1 && top >= -1 && bottom <= innerHeight + 1 &&
      [dialog, ...dialog.querySelectorAll('[class*=content], [class*=historyBody]')]
        .every(node => node.scrollWidth <= node.clientWidth + 1);
  }, modal);
  const busy = value => until(`Detalle con aria-busy=${value}`, () => waiter.evaluate(
    (modal, value) => Boolean(document.querySelector(`${modal} [aria-busy="${value}"]`)), modal, value));
  const heightsByOrientation = [
    [800, 800, 900, 1104, 1520, 2000],
    [240, 295, 688, 900, 900, 900],
  ];
  const viewports = heightsByOrientation.flatMap(heights =>
    auditWidths.map((width, index) => ({ width, height: heights[index] })));
  const resize = async ({ width, height }) => {
    const mobile = width <= 768;
    await waiter.command('Emulation.setDeviceMetricsOverride', {
      width, height, deviceScaleFactor: 1, mobile,
    });
    await waiter.command('Emulation.setTouchEmulationEnabled', { enabled: mobile });
    await viewport(waiter, width);
    assert.deepEqual(await waiter.evaluate(() => [innerHeight, matchMedia('(orientation: portrait)').matches]),
      [height, height >= width]);
  };
  const close = async (trigger, touch = false) => {
    await activate(waiter, `${modal} button`, 'Cerrar detalle', touch);
    await until('Detalle desmontado después del cierre', () => waiter.evaluate(() =>
      !document.querySelector('#order-detail-title')));
    await expectFocus(waiter, `${trigger}:focus`);
  };
  const countLines = () => waiter.evaluate(modal =>
    document.querySelectorAll(`${modal} [class*=lines] > li`).length, modal);
  const failures = [];
  for (const { number, count } of cases) {
    const maxima = Object.fromEntries(Object.keys(regions).map(name => [name, 0]));
    let passed = 0;
    for (const size of viewports) {
      await resize(size);
      const trigger = '[data-status=servido] h4 button';
      await activate(waiter, trigger, `Mesa ${number}`);
      await busy(true);
      await expectFocus(waiter, `${modal} button[aria-label="Cerrar detalle"]`);
      assert.equal(await countLines(), count);
      assert.ok(await checkBounds());
      assert.equal(await waiter.evaluate(modal => getComputedStyle(
        document.querySelector(`${modal} [class*=placeholder]`)).animationName, modal), 'none');
      const before = await measure();
      await resumeDetail();
      await busy(false);
      assert.equal(await countLines(), count);
      assert.ok(await checkBounds());
      const after = await measure();
      const differences = Object.fromEntries(Object.keys(regions).map(name => [name,
        Math.max(...before[name].map((value, dimension) => Math.abs(after[name][dimension] - value))),
      ]));
      for (const [name, difference] of Object.entries(differences)) maxima[name] = Math.max(maxima[name], difference);
      if (Object.values(differences).every(value => value <= 1)) passed++;
      else failures.push({ count, ...size, differences });
      await close(trigger);
    }
    t.diagnostic(`${count} líneas: ${passed}/12 dentro de 1 px, máximos CSS ${JSON.stringify(maxima)}`);
  }
  assert.deepEqual(failures, [], 'Las regiones conservan la geometría dentro de 1 px CSS');

  const trigger = 'main button';
  const shellDeltas = [];
  for (const { tablePath, count } of cases) {
    await waiter.command('Network.emulateNetworkConditions', {
      offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1,
    });
    await navigatePhase4(waiter, environment, tablePath.replace('/tables/', '/mesas/'));
    waiter.onEvent(captureResponse);
    await expectText(waiter, trigger, 'Ver comanda');
    await waiter.command('Network.emulateNetworkConditions', slow);
    for (const size of viewports) {
      await resize(size);
      await activate(waiter, trigger, 'Ver comanda');
      await busy(true);
      assert.equal(await countLines(), 1);
      assert.ok(await checkBounds());
      const before = await measure();
      await resumeDetail();
      await busy(false);
      assert.equal(await countLines(), count);
      assert.ok(await checkBounds());
      const after = await measure();
      shellDeltas.push(Math.max(...['caja', 'cabecera', 'contenido'].flatMap(region =>
        before[region].map((value, index) => Math.abs(after[region][index] - value)))));
      if (count === 8 && size.height === 240) {
        await key(waiter, 'Tab');
        assert.ok(await waiter.evaluate(modal => Boolean(document.activeElement?.closest(modal)), modal));
        assert.ok(await waiter.evaluate(modal => {
          const content = document.querySelector(`${modal} [aria-busy]`);
          content.scrollTop = content.scrollHeight;
          return content.scrollTop > 0;
        }, modal));
      }
      await close(trigger);
    }
  }
  const unknownMaximum = Math.max(...shellDeltas);
  t.diagnostic(`Volumen desconocido: ${shellDeltas.filter(value => value <= 1).length}/24, máximo CSS en caja, cabecera y contenido: ${unknownMaximum} px`);
  assert.ok(unknownMaximum <= 1);

  await resize({ width: 375, height: 800 });
  await activate(waiter, trigger, 'Ver comanda', true);
  await busy(true);
  const fulfill = async (code, data) => {
    const { requestId, responseHeaders } = await takeResponse();
    await waiter.command('Fetch.fulfillRequest', {
      requestId, responseCode: code,
      responseHeaders: responseHeaders.filter(({ name }) => ['content-type', 'access-control-allow-origin',
        'access-control-allow-credentials'].includes(name.toLowerCase())),
      body: Buffer.from(JSON.stringify(data)).toString('base64'),
    });
  };
  await fulfill(500, { message: 'No se pudo cargar la comanda de prueba.' });
  await expectText(waiter, `${modal} [role=alert]`, 'No se pudo cargar la comanda de prueba.');
  assert.ok(await checkBounds());
  await activate(waiter, `${modal} button`, 'Reintentar');
  const { data: empty } = await request(admin, cases.at(-1).orderPath);
  await fulfill(200, { ...empty, items: [] });
  await busy(false);
  assert.equal(await countLines(), 0);
  await expectText(waiter, `${modal} p`, 'La comanda no contiene productos.');
  assert.ok(await checkBounds());
  await close(trigger, true);
});

test('fase 4: carta, categorías y TPV en Chrome con API real', { timeout: 170_000 }, async t => {
  const isolated = await startEnvironment(t);
  const admin = await chrome.page(375, true);
  const waiter = await chrome.page(375, true);
  const kitchen = await chrome.page(375, true);
  t.after(() => Promise.all([admin.close(), waiter.close(), kitchen.close()]));
  await Promise.all([login(admin, 'admin', isolated), login(waiter, 'camarero', isolated), login(kitchen, 'cocina', isolated)]);
  const slow = { offline: false, latency: 550, downloadThroughput: 62_500, uploadThroughput: 31_250 };
  const normal = { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 };
  for (const page of [admin, waiter]) {
    await page.command('Network.enable');
    await page.command('Network.emulateNetworkConditions', slow);
  }
  const capture = async (page, screen, width) => {
    if (process.env.PHASE4_CAPTURE !== '1' || ![375, 768, 1440].includes(width)) return;
    await delay(350);
    await page.evaluate(() => { document.activeElement?.blur(); window.scrollTo(0, 0); });
    const fullPage = screen === 'carta' || screen === 'categorias';
    const { cssContentSize } = fullPage ? await page.command('Page.getLayoutMetrics') : {};
    const png = await page.command('Page.captureScreenshot', {
      format: 'png',
      ...(fullPage && { captureBeyondViewport: true,
        clip: { x: 0, y: 0, width, height: cssContentSize.height, scale: 1 } }),
    });
    await saveCapture(`fase-4-${screen}-${width}.png`, png.data);
  };
  const rectangles = (page, selectors) => page.evaluate(selectors => selectors.map(selector => {
    const node = document.querySelector(selector);
    if (!node) return null;
    const { x, y, width, height } = node.getBoundingClientRect();
    return [x, y + (node.closest('dialog') ? 0 : scrollY), width, height];
  }), selectors);
  const geometryErrors = [];
  const compare = (loading, loaded, context) => {
    for (const [index, rectangle] of loading.entries()) {
      if (!rectangle?.every((value, dimension) => Math.abs(loaded[index]?.[dimension] - value) <= 1)) {
        geometryErrors.push(`${context}, elemento ${index}: ${rectangle} frente a ${loaded[index]}`);
      }
    }
  };
  const navigate = (page, path) => navigatePhase4(page, isolated, path);
  const menuSelectors = ['main [class*=productCard]', 'main [class*=productCard] > :first-child'];
  const categorySelectors = ['main form', '#categories-list + * [class*=row]'];
  const composerSelectors = ['[aria-label="Carta para la comanda"] [class*=tile]', '#order-summary', 'dialog[open] footer'];
  const captureWidths = [375, 768, 1440];

  const tables = await request(waiter, '/tables', 'GET', undefined, isolated);
  const table = tables.data.find(({ number }) => number === tableNumber);
  await navigate(waiter, '/mesas');
  await activate(waiter, 'main a', tableLink(tableNumber, 4, 'libre'), true);
  await activate(waiter, 'main button', 'Abrir mesa', true);
  await activate(waiter, 'dialog[open] button', 'Abrir mesa', true);
  await expectText(waiter, 'main [role=status]', 'Mesa abierta.');

  for (const width of auditWidths) {
    const touch = width <= 768;
    await sizeTables(admin, width);
    await sizeTables(waiter, width);
    if (width === auditWidths[0]) {
      await openNavigation(admin);
      await activate(admin, 'aside a', 'Menú', touch);
    } else await activate(admin, 'main a', 'Ver carta', touch);
    await until('Skeleton de carta visible', () => admin.evaluate(() =>
      !!document.querySelector('[aria-label="Cargando carta"] [data-skeleton]')));
    const menuLoading = await rectangles(admin, menuSelectors);
    if (width === 375) {
      await admin.command('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
      assert.equal(await admin.evaluate(() => {
        const skeleton = document.querySelector('[aria-label="Cargando carta"] [data-skeleton]');
        return skeleton && getComputedStyle(skeleton).animationName;
      }), 'none');
      await admin.command('Emulation.setEmulatedMedia', { features: [] });
    }
    await expectText(admin, 'main article h2', dish);
    await viewport(admin, width);
    compare(menuLoading, await rectangles(admin, menuSelectors), `Carta ${width}`);
    await capture(admin, 'carta', width);

    await activate(admin, 'main a', 'Gestionar categorías', touch);
    await until('Skeleton de categorías visible', () => admin.evaluate(() =>
      !!document.querySelector('[aria-label="Cargando categorías"]')));
    const categoryLoading = await rectangles(admin, categorySelectors);
    await expectText(admin, 'main li strong', 'entrantes de demostración');
    await viewport(admin, width);
    compare(categoryLoading, await rectangles(admin, categorySelectors), `Categorías ${width}`);
    await capture(admin, 'categorias', width);

    if (width !== auditWidths[0]) {
      await waiter.command('Network.emulateNetworkConditions', normal);
      await navigate(waiter, '/mesas/' + table._id);
      await until('La apertura está disponible en el detalle', () => waiter.evaluate(() =>
        [...document.querySelectorAll('main button')].some(button => button.textContent.trim() === 'Nueva comanda')));
      await waiter.command('Network.emulateNetworkConditions', slow);
    }
    await activate(waiter, 'main button', 'Nueva comanda', width < 768);
    await expectFocus(waiter, '#order-title');
    await until('Skeleton del TPV visible', () => waiter.evaluate(() =>
      !!document.querySelector('dialog[open] [aria-label="Cargando carta"] [data-skeleton]')));
    const visibleComposer = width < 900 ? [composerSelectors[0], composerSelectors[2]] : composerSelectors;
    const composerLoading = await rectangles(waiter, visibleComposer);
    await until('Carta del TPV disponible', () => waiter.evaluate(dish =>
      Boolean(document.querySelector(`dialog[open] button[aria-label="Añadir ${dish}"]`)), dish));
    compare(composerLoading, await rectangles(waiter, visibleComposer), `TPV ${width}`);
    await viewport(waiter, width);
    assert.ok(await waiter.evaluate(() => {
      const dialog = document.querySelector('dialog[open]');
      const box = dialog.getBoundingClientRect();
      return box.left >= -1 && box.right <= innerWidth + 1 && dialog.scrollWidth <= dialog.clientWidth + 1;
    }));
    await key(waiter, 'Tab');
    await expectFocus(waiter, 'dialog[open] button[aria-label="Cerrar comanda"]:focus-visible');
    await activate(waiter, 'dialog[open] button', `Añadir ${dish}`, touch);
    await expectText(waiter, 'dialog[open] output', '5,50 USD');
    if (captureWidths.includes(width)) await capture(waiter, 'crear', width);
    if (width < 900) await activate(waiter, 'dialog[open] button', 'Ver resumen', touch);
    await expectText(waiter, 'dialog[open] h4', 'Productos por añadir');
    assert.ok(await waiter.evaluate(() => {
      const touchButtons = [...document.querySelectorAll('#order-summary button')];
      return touchButtons.every(button => button.getBoundingClientRect().height >= 44 &&
        button.getBoundingClientRect().width >= 44);
    }));
    if (width < 900) await capture(waiter, 'resumen', width);
    if (width !== auditWidths.at(-1)) await activate(waiter, 'dialog[open] button', 'Cerrar comanda', touch);
    t.diagnostic(`Carta, categorías y TPV comprobados a ${width} px`);
  }
  let submissions = 0;
  waiter.onEvent(({ method, params }) => {
    if (method === 'Network.requestWillBeSent' && params.request.url === isolated.api + '/orders' &&
        params.request.method === 'POST') submissions++;
  });
  await waiter.evaluate(() => {
    const button = document.querySelector('dialog[open] button[type=submit]');
    button.click();
    button.click();
  });
  await expectText(waiter, 'main [role=status]', 'Comanda creada. Total confirmado: 5,50 USD.');
  assert.equal(submissions, 1);
  waiter.onEvent(undefined);
  const currentTable = await request(waiter, '/tables/' + table._id, 'GET', undefined, isolated);
  const orderPath = '/orders/' + currentTable.data.opening.order;
  const queue = await request(kitchen, '/orders/kitchen', 'GET', undefined, isolated);
  assert.ok(queue.data.orders.some(order => order._id === currentTable.data.opening.order &&
    order.items.some(line => line.productName === dish && line.quantity === 1)));
  t.diagnostic('Comanda única recibida en cocina con total validado');

  for (const width of auditWidths) {
    await sizeTables(waiter, width);
    await waiter.command('Network.emulateNetworkConditions', normal);
    await navigate(waiter, '/mesas/' + table._id);
    await expectText(waiter, 'main button', 'Ver comanda');
    await waiter.command('Network.emulateNetworkConditions', slow);
    await activate(waiter, 'main button', 'Ver comanda', width < 768);
    await expectText(waiter, 'dialog[open] h2', `Mesa ${tableNumber}`);
    const detailSelectors = ['dialog[open] [class*=itemsList] li', 'dialog[open] footer'];
    const detailLoading = await rectangles(waiter, detailSelectors);
    await until('El detalle de la comanda ha cargado', () => waiter.evaluate(() =>
      Boolean(document.querySelector('dialog[open] [aria-busy=false]'))));
    await expectText(waiter, 'dialog[open] p', 'Cocina actualizará la comanda cuando termine la preparación.');
    compare(detailLoading, await rectangles(waiter, detailSelectors), `Detalle ${width}`);
    await viewport(waiter, width);
    await capture(waiter, 'detalle', width);
    if (width === 375) {
      await activate(waiter, 'dialog[open] button', 'Editar comanda', true);
      await activate(waiter, 'dialog[open] button', 'Ver resumen', true);
      await expectFocus(waiter, '#order-summary-title');
      await expectText(waiter, 'dialog[open] h4', 'Productos guardados');
      await waiter.evaluate(() => [...document.querySelectorAll('dialog[open] #order-summary label')]
        .find(label => label.textContent.trim() === 'Observaciones generales').control.focus());
      await waiter.command('Input.insertText', { text: 'Observación sintética' });
      await activate(waiter, 'dialog[open] button', 'Guardar cambios', true);
      await expectText(waiter, 'dialog[open] p', 'Cambios guardados.');
      const edited = await request(waiter, orderPath, 'GET', undefined, isolated);
      assert.equal(edited.data.notes, 'Observación sintética');
      assert.equal(edited.data.totalMinor, unitMinor);
    }
    await activate(waiter, 'dialog[open] button', 'Cerrar detalle', width <= 768);
    await expectFocus(waiter, 'main button[aria-label="Ver comanda"], main button');
    t.diagnostic(`Detalle de comanda comprobado a ${width} px`);
  }
  assert.deepEqual(geometryErrors, [], 'Los skeletons conservan la geometría con latencia simulada');
});

test('fase 4: filtros y fotografías persistentes de la carta', { timeout: 85_000 }, async t => {
  const isolated = await startEnvironment(t);
  const admin = await chrome.page(1440, false);
  const waiter = await chrome.page(1440, false);
  t.after(() => Promise.all([admin.close(), waiter.close()]));
  await Promise.all([login(admin, 'admin', isolated), login(waiter, 'camarero', isolated)]);
  const navigate = (page, path) => navigatePhase4(page, isolated, path);
  await admin.command('Network.enable');
  await navigate(admin, '/menu');
  await activate(admin, 'main button', 'entrantes de demostración');
  assert.equal(await admin.evaluate(() => document.querySelectorAll('main article').length), 1);
  await activate(admin, 'main button', 'Todos');
  await select(admin, 'main select[aria-label=Disponibilidad]', 'sold-out');
  await expectText(admin, 'main [role=status]', 'No hay platos que coincidan con los filtros');
  await select(admin, 'main select[aria-label=Disponibilidad]', '');
  await admin.evaluate(() => document.querySelector('main [type=search]').focus());
  await admin.command('Input.insertText', { text: 'asada' });
  assert.equal(await admin.evaluate(() => document.querySelectorAll('main article').length), 1);
  await admin.command('Network.setBlockedURLs', { urls: [isolated.api + '/products'] });
  await navigate(admin, '/menu');
  await until('Error de carta diferenciado', () => admin.evaluate(() => !!document.querySelector('main [role=alert]')));
  await admin.command('Network.setBlockedURLs', { urls: [] });
  await activate(admin, 'main button', 'Reintentar');
  await expectText(admin, 'main article h2', dish);

  const catalog = await request(admin, '/products', 'GET', undefined, isolated);
  const category = catalog.data[0].category._id;
  const payload = { name: 'Prueba técnica de imagen', price: 2, category };
  const blocked = await request(waiter, '/products', 'POST', payload, isolated);
  expectError(blocked, 403, 'FORBIDDEN');
  const invalid = await request(admin, '/products', 'POST', { ...payload, image: 'PHN2Zy8+' }, isolated);
  assert.equal(invalid.status, 400);
  await activate(admin, 'main button', 'Nuevo plato');
  await admin.evaluate(() => document.querySelector('dialog[open] input[name=name]').focus());
  await admin.command('Input.insertText', { text: payload.name });
  await admin.evaluate(() => document.querySelector('dialog[open] input[name=price]').focus());
  await admin.command('Input.insertText', { text: '2' });
  await select(admin, 'dialog[open] select[name=category]', category);
  const pickImage = async (color) => admin.evaluate(async color => {
    const canvas = document.createElement('canvas');
    canvas.width = 1200;
    canvas.height = 900;
    const context = canvas.getContext('2d');
    context.fillStyle = color;
    context.fillRect(0, 0, canvas.width, canvas.height);
    const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
    const files = new DataTransfer();
    files.items.add(new File([blob], 'prueba-tecnica.png', { type: blob.type }));
    const input = document.querySelector('dialog[open] input[type=file]');
    input.files = files.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));
  }, color);
  const previewReady = () => until('Previsualización WebP cargada', () => admin.evaluate(() =>
    document.querySelector('dialog[open] img[src^="data:image/webp"]')?.naturalWidth === 1200));
  const expectSaved = async (message) => {
    const outcome = await until('Resultado de guardar el plato', () => admin.evaluate(() =>
      (document.querySelector('dialog[open] [role=alert], main [role=status]')?.textContent ?? '').trim()));
    assert.equal(outcome, message);
  };
  await pickImage('#722f37');
  await previewReady();
  assert.deepEqual(await admin.evaluate(() => [...document.querySelectorAll('dialog[open] :invalid')]
    .map(element => element.name).filter(Boolean)), []);
  await activate(admin, 'dialog[open] button', 'Guardar');
  const getProduct = async () => (await request(admin, '/products', 'GET', undefined, isolated))
    .data.find(product => product.name === payload.name);
  await expectSaved('Plato creado');
  const created = await getProduct();
  assert.match(created.imageVersion, /^[a-f0-9]{64}$/);
  assert.ok(!Object.hasOwn(created, 'imageBinary'));
  const imagePath = '/products/' + created._id + '/image';
  assert.equal((await fetch(isolated.api + imagePath)).status, 401);
  const media = await admin.evaluate(async url => {
    const response = await fetch(url, { credentials: 'include' });
    return [response.status, response.headers.get('content-type'), (await response.blob()).size];
  }, isolated.api + imagePath);
  assert.equal(media[0], 200);
  assert.match(media[1], /^image\/webp/);
  assert.ok(media[2] > 30 && media[2] <= 512 * 1024);
  await navigate(admin, '/menu');
  await until('Foto autenticada persistente al recargar la carta', () => admin.evaluate(() =>
    [...document.querySelectorAll('main article img')].some(image => {
      image.scrollIntoView();
      return image.naturalWidth === 1200;
    })));
  await activate(admin, 'main button', `Editar ${payload.name}`);
  await pickImage('#292524');
  await previewReady();
  await activate(admin, 'dialog[open] button', 'Guardar');
  await expectSaved('Plato actualizado');
  assert.notEqual((await getProduct()).imageVersion, created.imageVersion);
  await activate(admin, 'main button', `Editar ${payload.name}`);
  await activate(admin, 'dialog[open] button', 'Quitar fotografía');
  await activate(admin, 'dialog[open] button', 'Guardar');
  await expectSaved('Plato actualizado');
  assert.ok(!(await getProduct()).imageVersion);
  assert.equal((await request(admin, imagePath, 'GET', undefined, isolated)).status, 404);
});

async function sizeTables(page, width) {
  const mobile = width < 768;
  await page.command('Emulation.setDeviceMetricsOverride', {
    width, height: mobile ? 800 : 1000, deviceScaleFactor: 1, mobile,
  });
  await page.command('Emulation.setTouchEmulationEnabled', { enabled: width <= 768 });
}

async function captureTables(page, screen, width) {
  if (process.env.PHASE3_CAPTURE !== '1') return;
  await delay(400);
  await page.evaluate(() => window.scrollTo(0, 0));
  const { cssContentSize } = await page.command('Page.getLayoutMetrics');
  const png = await page.command('Page.captureScreenshot', {
    format: 'png', captureBeyondViewport: true,
    clip: { x: 0, y: 0, width, height: cssContentSize.height, scale: 1 },
  });
  await saveCapture(`fase-3-${screen}-${width}.png`, png.data);
}

test('mesas en Chrome: plano, listado, detalle y skeletons en seis anchos', { timeout: 100_000 }, async t => {
  const page = await chrome.page(320, true);
  t.after(() => page.close());
  await login(page, 'admin');
  const geometry = (selector) => page.evaluate(selector => [...document.querySelectorAll(selector)].map(node => {
    const { x, y, width, height } = node.getBoundingClientRect();
    return [x, y + scrollY, width, height];
  }), selector);
  const compare = (skeleton, final, context) => {
    assert.ok(skeleton.length && skeleton.length === final.length, context);
    skeleton.forEach((rect, index) => {
      assert.ok(rect.every((value, dimension) => Math.abs(final[index][dimension] - value) <= 1),
        `${context}, elemento ${index}: ${rect} frente a ${final[index]}`);
    });
  };
  await page.command('Network.enable');
  await page.command('Network.emulateNetworkConditions', {
    offline: false, latency: 550, downloadThroughput: 62_500, uploadThroughput: 31_250,
  });
  for (const width of auditWidths) {
    await sizeTables(page, width);
    const touch = width <= 768;
    if (await page.evaluate(() => location.pathname === '/mesas')) {
      await activate(page, 'aside a', 'Inicio', touch);
      await expectText(page, 'main h1', 'Inicio');
    }
    const paused = [];
    page.onEvent(({ method, params }) => { if (method === 'Fetch.requestPaused') paused.push(params.requestId); });
    await page.command('Fetch.enable', { patterns: [
      { urlPattern: environment.api + '/tables', requestStage: 'Response' },
      { urlPattern: environment.api + '/tables/*', requestStage: 'Response' },
    ] });
    await activate(page, 'aside a', 'Mesas', touch);
    await until('La respuesta de mesas está en pausa', () => paused.length === 1);
    await expectText(page, 'main [role=status]', 'Cargando mesas…');
    const board = 'main dl, main section[aria-labelledby^=table-zone]';
    const tiles = 'main section[aria-labelledby^=table-zone] li';
    const symbols = `${tiles} svg[viewBox="0 0 150 116"]`;
    const floor = await geometry(`${board}, ${tiles}, ${symbols}`);
    assert.equal(floor.length, 10);
    if (width === 320) {
      const animation = () => page.evaluate(() => getComputedStyle(document.querySelector('main li strong')).animationName);
      await page.command('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }] });
      assert.notEqual(await animation(), 'none');
      await page.command('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
      assert.equal(await animation(), 'none');
      assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector('main li svg circle')).transitionDuration), '0s, 0s');
      await page.command('Emulation.setEmulatedMedia', { features: [] });
    }
    await viewport(page, width);
    await activate(page, 'main button', 'Listado', touch);
    const list = await geometry(`${board}, ${tiles}`);
    await page.command('Fetch.continueRequest', { requestId: paused.shift() });
    await until('Listado de mesas real', () => page.evaluate(() => document.querySelectorAll('main li a').length === 4));
    compare(list, await geometry(`${board}, ${tiles}`), `Listado a ${width} px`);
    await viewport(page, width);
    await activate(page, 'main button', 'Plano', touch);
    compare(floor, await geometry(`${board}, ${tiles}, ${symbols}`), `Plano a ${width} px`);
    await viewport(page, width);
    assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('main dl dd')].map(node => node.textContent)), ['1', '3', '75%']);
    await activate(page, 'main li a', tableLink(904, 4, 'libre'), touch);
    await expectFocus(page, '#selected-table');
    await until('La respuesta del detalle está en pausa', () => paused.length === 1);
    await expectText(page, 'main [role=status]', 'Cargando mesa…');
    const detail = 'section[aria-labelledby=selected-table]';
    const detailGeometry = `${detail}, ${detail} svg[viewBox="0 0 150 116"], ${detail} dl`;
    const loading = await geometry(detailGeometry);
    await page.command('Fetch.continueRequest', { requestId: paused.shift() });
    await expectText(page, `${detail} button`, 'Abrir mesa');
    compare(loading, await geometry(detailGeometry), `Detalle a ${width} px`);
    await viewport(page, width);
    await key(page, 'Tab');
    await expectFocus(page, '[aria-label="Volver a mesas"]');
    assert.ok(await page.evaluate(() =>
      document.activeElement.matches(':focus-visible') && getComputedStyle(document.activeElement).outlineStyle === 'solid'));
    await key(page, 'Enter');
    await expectFocus(page, 'a[aria-label="Mesa 904, 4 plazas, libre"]');
    await page.command('Fetch.disable');
    page.onEvent(undefined);
  }
});

test('mesas: operaciones, administración, acceso por rol y capturas', { timeout: 100_000 }, async t => {
  const pages = [];
  t.after(() => Promise.all(pages.map(page => page.close())));
  for (const role of ['admin', 'camarero', 'cocina']) {
    const page = await chrome.page(1440, false);
    pages.push(page);
    await login(page, role);
  }
  const [admin, waiter, kitchen] = pages;
  const adminButton = (name) => activate(admin, 'main button', name);
  await activate(admin, 'aside a', 'Mesas');
  await activate(admin, 'main a', 'Administrar mesas');
  await expectText(admin, 'main h1', 'Administrar mesas');
  for (const width of auditWidths) {
    await sizeTables(admin, width);
    await viewport(admin, width);
  }
  await sizeTables(admin, 1440);
  async function fill(page, id, value) {
    await page.evaluate(id => {
      const input = document.getElementById(id);
      input.focus();
      input.select();
    }, id);
    await page.command('Input.insertText', { text: value });
  }
  await until('Formulario habilitado', () => admin.evaluate(() => !document.querySelector('#table-number')?.readOnly));
  await fill(admin, 'table-number', '908');
  await fill(admin, 'table-capacity', '8');
  await fill(admin, 'table-zone', 'Terraza');
  await adminButton('Crear mesa');
  await expectText(admin, 'main [role=status]', 'Mesa creada');
  await adminButton('Editar mesa 908');
  await expectFocus(admin, '#table-number');
  await fill(admin, 'table-capacity', '6');
  await adminButton('Guardar cambios');
  await expectText(admin, 'main [role=status]', 'Mesa actualizada');
  const { data: tables } = await request(admin, '/tables');
  const destination = tables.find(table => table.number === 908);
  const source = tables.find(table => table.number === 904);
  assert.equal(destination.capacity, 6);
  assert.equal(destination.zone, 'Terraza');

  await activate(waiter, 'aside a', 'Mesas');
  await until('Camarero ve el plano', () => waiter.evaluate(() => document.querySelectorAll('main li a').length === 5));
  assert.equal(await waiter.evaluate(() => !!document.querySelector('main a[href="/mesas/administrar"]')), false);
  expectError(await request(waiter, '/tables', 'POST', { number: 910, capacity: 2 }), 403, 'FORBIDDEN');
  expectError(await request(kitchen, '/tables'), 403, 'FORBIDDEN');
  await kitchen.command('Page.navigate', { url: environment.origin + `/mesas/${source._id}` });
  await expectText(kitchen, 'main h1', 'Acceso denegado');

  await select(waiter, '#table-zone-filter', ':Terraza');
  assert.equal(await waiter.evaluate(() => document.querySelector('main li svg g').childElementCount), 6);
  assert.ok(await waiter.evaluate(() => !!document.querySelector('main li svg > rect')));
  await select(waiter, '#table-status-filter', 'ocupada');
  await expectText(waiter, 'main [role=status]', 'No hay mesas con estos filtros.');
  await select(waiter, '#table-status-filter', '');
  await select(waiter, '#table-zone-filter', '');
  await activate(waiter, 'main li a', tableLink(901, 4, 'ocupada'));
  await activate(waiter, 'main button', 'Ver comanda');
  await expectText(waiter, 'dialog[open] h3', 'Productos de la comanda');
  await expectText(waiter, 'dialog[open] span', dish);
  await activate(waiter, 'dialog[open] button', 'Cerrar detalle');
  await expectFocus(waiter, 'section[aria-labelledby=selected-table] button');
  await activate(waiter, 'main a', 'Volver a mesas');

  for (const width of [1440, 768, 375]) {
    const touch = width <= 768;
    await sizeTables(waiter, width);
    await viewport(waiter, width);
    await captureTables(waiter, 'plano', width);
    await activate(waiter, 'main button', 'Listado', touch);
    await viewport(waiter, width);
    await captureTables(waiter, 'listado', width);
    await activate(waiter, 'main button', 'Plano', touch);
    await activate(waiter, 'main li a', tableLink(901, 4, 'ocupada'), touch);
    await expectText(waiter, 'main button', 'Ver comanda');
    await viewport(waiter, width);
    await captureTables(waiter, 'detalle', width);
    await activate(waiter, 'main a', 'Volver a mesas', touch);
  }

  await activate(waiter, 'main li a', tableLink(904, 4, 'libre'), true);
  await activate(waiter, 'main button', 'Abrir mesa', true);
  await activate(waiter, 'dialog[open] button', 'Abrir mesa', true);
  await expectText(waiter, 'main [role=status]', 'Mesa abierta.');
  await activate(waiter, 'main button', 'Asignar camarero', true);
  await select(waiter, '#operation-option', 'fixture-camarero', true);
  await activate(waiter, 'dialog[open] button', 'Asignar', true);
  await expectText(waiter, 'main [role=status]', 'Camarero asignado.');
  await activate(waiter, 'main button', 'Trasladar apertura', true);
  await select(waiter, '#operation-option', destination._id);
  await activate(waiter, 'dialog[open] button', 'Trasladar', true);
  await expectText(waiter, 'main h3', 'Mesa 908');
  await expectText(waiter, 'main dd', 'fixture-camarero@example.test');
  await activate(waiter, 'main button', 'Liberar mesa', true);
  await activate(waiter, 'dialog[open] button', 'Liberar mesa', true);
  await expectText(waiter, 'main [role=status]', 'Mesa liberada.');
  await until('Traslado y liberación sincronizados en el plano', () => waiter.evaluate(() =>
    ['Mesa 908, 6 plazas, libre', 'Mesa 904, 4 plazas, libre'].every(label =>
      [...document.querySelectorAll('main li a')].some(link => link.getAttribute('aria-label') === label))));

  const disposable = await request(admin, '/tables', 'POST', { number: 909, capacity: 2 });
  assert.equal(disposable.status, 201);
  await activate(waiter, 'main button', 'Actualizar mesas', true);
  await activate(waiter, 'main li a', tableLink(909, 2, 'libre'), true);
  await expectText(waiter, 'main h3', 'Mesa 909');
  await expectText(waiter, 'main button', 'Abrir mesa');
  admin.onEvent(({ method }) => {
    if (method === 'Page.javascriptDialogOpening') void admin.command('Page.handleJavaScriptDialog', { accept: true });
  });
  await adminButton('Retirar mesa 909');
  await expectText(admin, 'main [role=status]', 'Mesa retirada');
  await until('El plano sincroniza el retiro mediante sondeo', () => waiter.evaluate(() =>
    !document.querySelector('main li a[aria-label^="Mesa 909,"]')));
  await expectText(waiter, 'main [role=alert]', 'Mesa no encontrada');

  const paused = [];
  waiter.onEvent(({ method, params }) => { if (method === 'Fetch.requestPaused') paused.push(params.requestId); });
  await waiter.command('Fetch.enable', { patterns: [{ urlPattern: environment.api + '/tables', requestStage: 'Response' }] });
  await waiter.command('Page.navigate', { url: environment.origin + '/mesas' });
  await until('GET de mesas para simular error', () => paused.length === 1);
  const fulfill = (responseCode, data) => waiter.command('Fetch.fulfillRequest', {
    requestId: paused.shift(), responseCode,
    responseHeaders: [
      { name: 'Content-Type', value: 'application/json' },
      { name: 'Access-Control-Allow-Origin', value: environment.origin },
      { name: 'Access-Control-Allow-Credentials', value: 'true' },
    ],
    body: Buffer.from(JSON.stringify(data)).toString('base64'),
  });
  await fulfill(500, { message: 'Servicio de mesas temporalmente indisponible' });
  await expectText(waiter, 'main [role=alert]', 'Servicio de mesas temporalmente indisponible');
  await activate(waiter, 'main button', 'Reintentar', true);
  await until('GET de mesas para simular restaurante vacío', () => paused.length === 1);
  await fulfill(200, []);
  await expectText(waiter, 'main [role=status]', 'Todavía no hay mesas registradas.');
  await viewport(waiter, 375);
});

test('ventas distingue carga, resultado, vacío y error en los seis anchos', { timeout: 100_000 }, async t => {
  const page = await chrome.page(320, true);
  t.after(() => page.close());
  await login(page, 'admin');
  await page.command('Network.enable');
  await page.command('Network.emulateNetworkConditions', {
    offline: false, latency: 550, downloadThroughput: 62_500, uploadThroughput: 31_250,
  });
  for (const width of auditWidths) {
    const mobile = width < 768;
    await page.command('Emulation.setDeviceMetricsOverride', {
      width, height: mobile ? 800 : 1000, deviceScaleFactor: 1, mobile,
    });
    await page.command('Emulation.setTouchEmulationEnabled', { enabled: mobile });
    if (await page.evaluate(() => location.pathname === '/ventas')) {
      await activate(page, 'aside a', 'Inicio', mobile);
      await expectText(page, 'aside a[aria-current=page]', 'Inicio');
    }

    // Hold the real response just long enough to inspect the skeleton deterministically.
    const paused = [];
    page.onEvent(({ method, params }) => {
      if (method === 'Fetch.requestPaused') paused.push(params.requestId);
    });
    await page.command('Fetch.enable', { patterns: [
      { urlPattern: environment.api + '/sales?*', requestStage: 'Response' },
    ] });
    await activate(page, 'aside a', 'Ventas', mobile);
    await until('La respuesta de ventas está en pausa', () => paused.length);
    await expectText(page, 'main [role=status]', 'Cargando ventas…');
    await viewport(page, width);
    const geometry = () => page.evaluate(() => {
      const bounds = node => {
        const { x, y, width, height } = node.getBoundingClientRect();
        return [x, y + scrollY, width, height];
      };
      return [...document.querySelectorAll(
        '[aria-labelledby="sales-summary"] dl, section[aria-label=Resultados], thead, tbody tr:first-child',
      )].map(bounds);
    });
    assert.equal(await page.evaluate(() => document.querySelectorAll('tbody [data-skeleton]').length), 10);
    const loading = await geometry();
    assert.equal(loading.length, 4);
    for (const requestId of paused) await page.command('Fetch.continueRequest', { requestId });
    await until('Ventas renderiza los resultados persistidos', () => page.evaluate(() =>
      !!document.querySelector('tbody tr:not([data-skeleton])')));
    await page.command('Fetch.disable');
    page.onEvent(undefined);
    await viewport(page, width);
    const loaded = await geometry();
    for (const [index, rectangle] of loading.entries()) {
      assert.ok(rectangle.every((value, dimension) => Math.abs(loaded[index][dimension] - value) <= 1),
        `Geometría de resultados, cabecera o primera fila cambió en ${width} px`);
    }
    await expectFocus(page, 'main h1');

    await select(page, '#sales-method', 'card');
    await activate(page, 'main button', 'Aplicar filtros', mobile);
    await expectText(page, 'main p', 'No hay ventas para estos filtros.');
    assert.equal(await page.evaluate(() => document.querySelectorAll('tbody tr').length), 0);
    await viewport(page, width);

    await page.evaluate(() => {
      document.querySelector('#sales-from').value = '2030-01-02';
      document.querySelector('#sales-to').value = '2030-01-01';
    });
    const error = await request(page, '/sales?from=2030-01-02&to=2030-01-01');
    expectError(error, 400, 'INVALID_SALE_QUERY');
    await activate(page, 'main button', 'Aplicar filtros', mobile);
    await expectText(page, 'main [role=alert]', error.data.message);
    assert.equal(await page.evaluate(() => document.querySelectorAll('tbody tr').length), 0);
    await viewport(page, width);
  }
});

test('navegación administrativa y configuración en los seis anchos', { timeout: 100_000 }, async t => {
  const page = await chrome.page(320, true);
  t.after(() => page.close());
  await login(page, 'admin');
  for (const width of auditWidths) {
    const mobile = width < 768;
    await page.command('Emulation.setDeviceMetricsOverride', {
      width, height: mobile ? 800 : 1000, deviceScaleFactor: 1, mobile,
    });
    await page.command('Emulation.setTouchEmulationEnabled', { enabled: mobile });
    for (const [label, heading, selector = 'aside a'] of [
      ['Cocina', 'Cocina'],
      ['Inicio', 'Inicio'],
      ['Menú', 'Menú del Restaurante'],
      ['Categorías', 'Categorías'],
      ['Mesas', 'Mesas'],
      ['Administrar mesas', 'Administrar mesas', 'main a'],
      ['Empleados', 'Empleados'],
      ['Mi perfil', 'Mi perfil'],
    ]) {
      if (mobile && ['Menú', 'Categorías', 'Empleados', 'Mi perfil'].includes(label)) {
        await openNavigation(page);
      }
      await activate(page, selector, label, mobile);
      await expectText(page, 'main h1', heading);
      await expectFocus(page, 'main h1');
      await until(`Carga inicial de ${label}`, () => page.evaluate(() =>
        !document.querySelector('main [aria-busy=true], main [data-loading=true], main [data-skeleton], main [role=status][aria-label^=Cargando]')));
      await viewport(page, width);
    }

    await activate(page, 'main a', 'Volver', mobile);
    await expectFocus(page, 'aside a[href="/perfil"]');
    let response;
    const url = environment.api + '/restaurant-settings';
    page.onEvent(({ method, params }) => {
      if (method === 'Fetch.requestPaused') response = params.requestId;
    });
    await page.command('Fetch.enable', { patterns: [{ urlPattern: url, requestStage: 'Response' }] });
    if (mobile) await openNavigation(page);
    await activate(page, 'aside a', 'Configuración', mobile);
    await until('La respuesta de configuración está en pausa', () => response);
    await expectText(page, 'main [role=status]', 'Cargando configuración…');
    await expectFocus(page, 'main h1');
    await viewport(page, width);
    const geometry = () => page.evaluate(() => [...document.querySelectorAll('main form, main fieldset, main button[type=submit]')]
      .map(node => {
        const { x, y, width, height } = node.getBoundingClientRect();
        return [x, y + scrollY, width, height];
      }));
    assert.ok(await page.evaluate(() => document.querySelector('main form[data-skeleton]')?.inert));
    const loading = await geometry();
    assert.equal(loading.length, 4);
    await page.command('Fetch.continueRequest', { requestId: response });
    await until('El formulario de configuración está disponible', () => page.evaluate(() =>
      document.querySelector('main form:not([inert]):not([hidden])') !== null));
    await page.command('Fetch.disable');
    page.onEvent(undefined);
    await expectText(page, 'main [role=status]', 'Aún no se ha guardado la configuración.');
    await viewport(page, width);
    const loaded = await geometry();
    for (const [index, rectangle] of loading.entries()) {
      assert.ok(rectangle.every((value, dimension) => Math.abs(loaded[index][dimension] - value) <= 1),
        `Geometría de configuración cambió en ${width} px`);
    }
    await expectFocus(page, 'main h1');
    await key(page, 'Tab');
    await expectFocus(page, 'main fieldset:first-of-type input:first-of-type');
  }
});

async function verifySale(admin, waiter, order, saleId, click) {
  expectError(await request(waiter, '/sales'), 403, 'FORBIDDEN');
  await click(admin, 'aside a', 'Ventas');
  await expectFocus(admin, 'main h1');
  const reference = `Venta ${saleId.slice(-8)}`;
  await expectText(admin, 'tbody td span', reference);
  const rows = await admin.evaluate(id => [...document.querySelectorAll('tbody tr')]
    .filter(row => row.querySelector('td span')?.textContent === id)
    .map(row => [...row.cells].slice(1).map(cell => cell.textContent)), reference);
  assert.equal(rows.length, 1);
  assert.equal(rows[0][0], 'Efectivo');
  assert.equal(normalize(rows[0][1]), totalLabel);
  const history = await request(admin, '/sales');
  assert.equal(history.status, 200);
  const sales = history.data.sales.filter(sale => sale.order === order.id);
  assert.equal(sales.length, 1);
  assert.equal(sales[0]._id, saleId);
  assert.equal(sales[0].amountMinor, totalMinor);
  assert.equal(sales[0].method, 'cash');
}

test('fase 5: tablero de cocina, sondeo y preparación en Chrome', { timeout: 150_000 }, async t => {
  const kitchen = await chrome.page(375, true);
  const waiter = await chrome.page(375, true);
  const admin = await chrome.page(1440, false);
  t.after(() => Promise.all([kitchen.close(), waiter.close(), admin.close()]));
  await Promise.all([login(kitchen, 'cocina'), login(waiter, 'camarero'), login(admin, 'admin')]);

  const loaded = () => until('Las tres columnas han recibido su respuesta', () => kitchen.evaluate(() =>
    document.querySelectorAll('main section[data-status][aria-busy=false]').length === 3));
  const resize = (width) => kitchen.command('Emulation.setDeviceMetricsOverride', {
    width, height: width < 768 ? 800 : 1000, deviceScaleFactor: 1, mobile: width < 768,
  });
  const throttle = (latency, downloadThroughput, uploadThroughput) =>
    kitchen.command('Network.emulateNetworkConditions', { offline: false, latency, downloadThroughput, uploadThroughput });
  const orderPatterns = [
    { urlPattern: environment.api + '/orders/kitchen' },
    { urlPattern: environment.api + '/orders?*' },
  ];
  const paused = [];
  const pauseOrders = async (requestStage) => {
    kitchen.onEvent(({ method, params }) => { if (method === 'Fetch.requestPaused') paused.push(params.requestId); });
    await kitchen.command('Fetch.enable', { patterns: orderPatterns.map(pattern => ({ ...pattern, requestStage })) });
  };
  const resumeOrders = async () => {
    await kitchen.command('Fetch.disable');
    kitchen.onEvent(undefined);
  };
  const geometry = () => kitchen.evaluate(() => [...document.querySelectorAll('main section[data-status]')].flatMap(lane =>
    [lane.firstElementChild, lane.querySelector('article')].map(node => {
      const { x, y, width, height } = node.getBoundingClientRect();
      return [x, y + scrollY, width, height];
    })));
  const capture = async (page, screen, fullPage = false) => {
    if (process.env.PHASE5_CAPTURE !== '1') return;
    await page.evaluate(() => { document.activeElement?.blur(); window.scrollTo(0, 0); });
    const { cssContentSize } = fullPage ? await page.command('Page.getLayoutMetrics') : {};
    const { data } = await page.command('Page.captureScreenshot', { format: 'png',
      ...(fullPage && { captureBeyondViewport: true,
        clip: { x: 0, y: 0, width: cssContentSize.width, height: cssContentSize.height, scale: 1 } }),
    });
    await saveCapture(`fase-5-kds-${screen}.png`, data);
  };
  await kitchen.command('Network.enable');
  await throttle(550, 62_500, 31_250);
  await kitchen.command('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  await kitchen.command('Page.bringToFront');
  for (const width of auditWidths) {
    await resize(width);
    await expectText(kitchen, 'main h1', 'Servicio de cocina');
    await until('Cola de inicio terminada', () => kitchen.evaluate(() =>
      !!document.querySelector('main div[aria-busy=false]')));
    await pauseOrders('Request');
    await activate(kitchen, 'aside a', 'Cocina');
    await expectText(kitchen, 'main h1', 'Cocina');
    await until('Sondeos iniciales en pausa', () => paused.length >= 2);
    await until(`Skeleton visible a ${width} px`, () => kitchen.evaluate(() =>
      document.querySelectorAll('main article[inert]').length === 3));
    assert.equal(await kitchen.evaluate(() =>
      getComputedStyle(document.querySelector('article[inert] [data-placeholder]')).animationName), 'none');
    await viewport(kitchen, width);
    const skeleton = await geometry();
    paused.length = 0;
    await resumeOrders();
    await loaded();
    const resolved = await geometry();
    for (const [index, rectangle] of skeleton.entries()) {
      assert.ok(rectangle.every((value, dimension) => Math.abs(resolved[index][dimension] - value) <= 1),
        `Geometría en ${width}px, elemento ${index}: ${rectangle} frente a ${resolved[index]}`);
    }
    await viewport(kitchen, width);
    assert.deepEqual(await kitchen.evaluate(() => [...document.querySelectorAll('main section[data-status]')]
      .map(lane => [lane.dataset.status, lane.querySelectorAll('article[data-ticket]').length])),
    [['pendiente', 1], ['cocinando', 1], ['listo', 1]]);
    assert.ok(await kitchen.evaluate(() => [...document.querySelectorAll('main button, main select')]
      .every(control => control.getBoundingClientRect().height >= 44)));
    if (width !== auditWidths.at(-1)) await activate(kitchen, 'aside a', 'Inicio');
  }
  t.diagnostic('Geometría de columnas y tickets con red lenta y movimiento reducido en los seis anchos');
  await throttle(0, -1, -1);
  const timer = () => kitchen.evaluate(() => document.querySelector('main [role=timer]').textContent);
  const initialTime = await timer();
  await until('El temporizador avanza entre sondeos', async () => (await timer()) !== initialTime);
  const createdAt = await kitchen.evaluate(() => document.querySelector('main article time').dateTime);
  const actual = (await timer()).split(':').reduce((total, part) => total * 60 + Number(part), 0);
  assert.ok(Math.abs((Date.now() - Date.parse(createdAt)) / 1000 - actual) < 3);

  await resize(375);
  await activate(kitchen, 'aside a', 'Inicio');
  await expectText(kitchen, 'main h1', 'Servicio de cocina');
  await activate(kitchen, 'aside a', 'Cocina');
  await expectFocus(kitchen, '#kds-title');
  await loaded();
  await key(kitchen, 'Tab');
  await expectFocus(kitchen, 'main button:first-child');
  assert.ok(await kitchen.evaluate(() => document.activeElement.matches(':focus-visible') &&
    getComputedStyle(document.activeElement).outlineStyle !== 'none'));

  const ticket = await kitchen.evaluate(() => {
    const card = document.querySelector('section[data-status=pendiente] article');
    card.querySelector('button').focus();
    return card.dataset.ticket;
  });
  const focusSelector = `article[data-ticket="${ticket}"] button[data-next=cocinando]`;
  const startPosition = await kitchen.evaluate(selector => {
    const node = document.querySelector(selector);
    window.kdsFocusedButton = node;
    return [node.getBoundingClientRect().top, scrollY];
  }, focusSelector);
  const order = await openAndOrder(waiter, kitchen, (page, selector, name) => activate(page, selector, name, true));
  await kitchen.command('Page.bringToFront');
  expectError(await request(waiter, '/orders/kitchen'), 403, 'FORBIDDEN');
  expectError(await request(waiter, order.linePath, 'PATCH', { status: 'cocinando' }), 403, 'FORBIDDEN');
  expectError(await request(kitchen, '/orders/ready'), 403, 'FORBIDDEN');
  expectError(await request(kitchen, order.orderPath + '/status', 'PATCH', { status: 'servido' }), 403, 'FORBIDDEN');
  await expectText(kitchen, 'main [role=status]', `Nueva comanda #${order.id.slice(-4)}`);
  assert.deepEqual(await kitchen.evaluate(selector => {
    const node = document.querySelector(selector);
    return [node === window.kdsFocusedButton && node === document.activeElement, node.getBoundingClientRect().top, scrollY];
  }, focusSelector), [true, ...startPosition]);
  assert.deepEqual(await kitchen.evaluate(() => [...document.querySelectorAll('section[data-status=pendiente] article')]
    .map(card => [card.dataset.ticket, card.dataset.longest ?? null])), [[ticket, 'true'], [order.id, null]]);
  await expectText(kitchen, `article[data-ticket="${ticket}"] footer strong`, 'Mayor espera');

  const note = 'Avisar a sala antes de sacar el plato.';
  assert.equal((await request(waiter, `/orders/${ticket}`, 'PATCH', { revision: 0, notes: note })).status, 200);
  await activate(kitchen, 'main button', 'Actualizar cola');
  await expectText(kitchen, `article[data-ticket="${ticket}"] p span`, `Observaciones de cocina${note}`);
  await capture(kitchen, 'movil-375', true);
  await resize(768);
  await viewport(kitchen, 768);
  await capture(kitchen, 'tablet-768');
  await navigatePhase4(admin, environment, '/cocina');
  await expectText(admin, 'main article li span', 'Alérgenos en carta · leche');
  await until('Camarero vinculado a la apertura de la mesa', () => admin.evaluate(() =>
    [...document.querySelectorAll('main article header p')].some(node => node.textContent.startsWith('Camarero · '))));
  await viewport(admin, 1440);
  await capture(admin, 'escritorio-1440');
  await kitchen.command('Page.bringToFront');
  await resize(1920);
  await activate(kitchen, 'main button', 'Pantalla completa');
  await until('Pantalla completa nativa para el tablero', () => kitchen.evaluate(() =>
    document.fullscreenElement === document.querySelector('main')));
  await viewport(kitchen, 1920);
  await capture(kitchen, 'pantalla-completa-1920');
  await activate(kitchen, 'main button', 'Salir de pantalla completa');
  await until('El tablero vuelve a la navegación normal', () => kitchen.evaluate(() => !document.fullscreenElement));
  await resize(375);
  await select(kitchen, 'main label:first-child select', String(tableNumber));
  assert.equal(await kitchen.evaluate(() => document.querySelectorAll('main section:not([hidden]) article[data-ticket]').length), 1);
  await select(kitchen, 'main label:nth-child(2) select', 'cocinando');
  await expectText(kitchen, 'section:not([hidden]) p', 'No hay comandas para esta mesa.');
  await select(kitchen, 'main label:nth-child(2) select', '');

  const patches = [];
  kitchen.onEvent(({ method, params }) => {
    if (method === 'Network.requestWillBeSent' && params.request.method === 'PATCH') patches.push(params.request.url);
  });
  const orderCard = `article[data-ticket="${order.id}"]`;
  const suffix = `${dish}, Mesa ${tableNumber}, pedido ${order.id.slice(-4)}`;
  await kitchen.evaluate(selector => {
    const action = document.querySelector(selector);
    action.focus();
    action.click();
    action.click();
  }, `${orderCard} button[data-next=cocinando]`);
  await expectText(kitchen, 'main [role=status]', 'Preparación iniciada.');
  await expectFocus(kitchen, `${orderCard} button[data-next=listo]`);
  await activate(kitchen, 'main button', `Marcar listo ${suffix}`, true);
  await expectText(kitchen, 'main [role=status]', 'Pedido listo.');
  await expectText(kitchen, `section[data-status=listo] ${orderCard} footer span`, '2 de 2 platos listos');
  assert.deepEqual(patches, [environment.api + order.linePath, environment.api + order.linePath]);
  assert.equal((await request(waiter, order.orderPath)).data.status, 'listo');
  await waiter.command('Page.bringToFront');
  await expectText(waiter, '[role=status]', `Pedido listo para servir (${order.id.slice(-4)}).`);
  await until('La alerta de sala muestra dos pedidos listos', () => waiter.evaluate(() =>
    document.querySelector('aside a[href="/pedidos/listos"]')?.getAttribute('aria-label')?.endsWith('2 pedidos')));
  assert.equal((await request(waiter, order.orderPath + '/status', 'PATCH', { status: 'servido' })).status, 200);
  await kitchen.command('Page.bringToFront');
  await until('Cocina retira la comanda servida por sondeo', () => kitchen.evaluate(selector =>
    !document.querySelector(selector), orderCard));
  t.diagnostic('Recepción automática, sin duplicar PATCH, traspaso entre columnas y aviso a sala');

  await pauseOrders('Response');
  await kitchen.command('Page.navigate', { url: environment.origin + '/cocina' });
  const fulfill = (requestId, responseCode, data) => kitchen.command('Fetch.fulfillRequest', {
    requestId, responseCode,
    responseHeaders: [
      { name: 'Content-Type', value: 'application/json' },
      { name: 'Access-Control-Allow-Origin', value: environment.origin },
      { name: 'Access-Control-Allow-Credentials', value: 'true' },
    ],
    body: Buffer.from(JSON.stringify(data)).toString('base64'),
  });
  await until('Primeras respuestas en pausa', () => paused.length === 2);
  await Promise.all(paused.splice(0).map(id => fulfill(id, 500, { message: 'Servicio temporalmente indisponible' })));
  await expectText(kitchen, 'main [role=alert]', 'Servicio temporalmente indisponible');
  await expectText(kitchen, 'main section p', 'Columna sin actualizar.');
  await activate(kitchen, 'main button', 'Actualizar cola');
  await until('Reintento en pausa', () => paused.length === 2);
  await Promise.all(paused.splice(0).map(id => fulfill(id, 200, { orders: [] })));
  await loaded();
  assert.equal(await kitchen.evaluate(() => [...document.querySelectorAll('main section p')]
    .filter(node => node.textContent === 'No hay comandas en este estado.').length), 3);
  assert.ok(await kitchen.evaluate(() => !document.querySelector('main [role=alert]')));
  await viewport(kitchen, 375);
  await resumeOrders();
  t.diagnostic('Carga, error y vacío comprobados por separado');
});

async function anonymousChecks(order, target) {
  for (const [path, method] of [
    [order.path, 'GET'], [order.openingPath, 'POST'], ['/orders', 'POST'], ['/orders/kitchen', 'GET'],
    [order.linePath, 'PATCH'], ['/orders/ready', 'GET'], [order.orderPath + '/status', 'PATCH'],
    [order.orderPath + '/account', 'GET'], [order.orderPath + '/payment', 'POST'], ['/sales', 'GET'],
  ]) {
    const response = await fetch(target.api + path, { method, signal: AbortSignal.timeout(5000) });
    expectError({ status: response.status, data: await response.json() }, 401, 'SESSION_INVALID');
  }
}

for (const [width, mobile] of [[375, true], [1440, false]]) {
  test(`apertura a venta a ${width} px (${mobile ? 'tacto' : 'teclado'})`, { timeout: 100_000 }, async t => {
    // Each run starts with an unused table and its own production-strength login rate limit.
    const isolated = await startEnvironment(t);
    const pages = [];
    t.after(async () => { await Promise.all(pages.map(page => page.close())); });
    for (const role of ['camarero', 'cocina', 'admin']) {
      const page = await chrome.page(width, mobile);
      pages.push(page);
      await login(page, role, isolated);
    }
    const [waiter, kitchen, admin] = pages;
    const click = (page, selector, name) => activate(page, selector, name, mobile);
    const order = await openAndOrder(waiter, kitchen, click);
    await viewport(waiter, width);
    await anonymousChecks(order, isolated);
    await prepareAndServe(waiter, kitchen, order, click);
    await viewport(kitchen, width);
    const saleId = await billAndPay(waiter, kitchen, order, click);
    await verifySale(admin, waiter, order, saleId, click);
    await viewport(admin, width);
  });
}

test('fase 6: cobro con tarjeta, historial y estadísticas en Chrome', { timeout: 145_000 }, async t => {
  const isolated = await startEnvironment(t);
  const waiter = await chrome.page(375, true);
  const admin = await chrome.page(1440, false);
  t.after(() => Promise.all([waiter.close(), admin.close()]));
  await Promise.all([login(waiter, 'camarero', isolated), login(admin, 'admin', isolated)]);
  const slow = { offline: false, latency: 550, downloadThroughput: 62_500, uploadThroughput: 31_250 };
  const emulate = async (page, conditions) => {
    await page.command('Network.enable');
    await page.command('Network.emulateNetworkConditions', conditions);
  };
  const pauseResponse = async (page, path) => {
    let response;
    page.onEvent(({ method, params }) => {
      if (method === 'Fetch.requestPaused') response = params.requestId;
    });
    await page.command('Fetch.enable', { patterns: [
      { urlPattern: isolated.api + path, requestStage: 'Response' },
    ] });
    return async () => {
      const requestId = await until(`Respuesta en pausa de ${path}`, () => response);
      await page.command('Fetch.continueRequest', { requestId });
      await page.command('Fetch.disable');
      page.onEvent(undefined);
    };
  };
  const capture = async (page, view, width, full = true) => {
    if (process.env.PHASE6_CAPTURE !== '1' || ![375, 768, 1440].includes(width)) return;
    await page.evaluate(() => window.scrollTo(0, 0));
    const { cssContentSize } = await page.command('Page.getLayoutMetrics');
    const { data } = await page.command('Page.captureScreenshot', full ? {
      format: 'png', captureBeyondViewport: true,
      clip: { x: 0, y: 0, width, height: cssContentSize.height, scale: 1 },
    } : { format: 'png' });
    await saveCapture(`fase-6-${view}-${width}.png`, data);
  };
  const geometry = (page, selectors) => page.evaluate(selectors => selectors.map(selector => {
    const { x, y, width, height } = document.querySelector(selector).getBoundingClientRect();
    return [x, y + scrollY, width, height];
  }), selectors);
  const stable = (before, after, width, view) => {
    for (const [index, rectangle] of before.entries()) {
      assert.ok(rectangle.every((value, dimension) => Math.abs(after[index][dimension] - value) <= 1),
        `${view} cambia de geometría a ${width} px (${JSON.stringify(before)} → ${JSON.stringify(after)})`);
    }
  };
  const table = (await request(waiter, '/tables', 'GET', undefined, isolated)).data.find(item => item.number === 903);
  const tablePath = '/tables/' + table._id;
  const opening = (await request(waiter, tablePath, 'GET', undefined, isolated)).data.opening;
  const accountPath = '/orders/' + opening.order + '/account';
  const account = (await request(waiter, accountPath, 'GET', undefined, isolated)).data;
  const formatted = new Intl.NumberFormat('es-ES', { style: 'currency', currency: account.currency, currencyDisplay: 'code' })
    .format(account.totalMinor / 100);
  await activate(waiter, 'aside a', 'Mesas', true);
  await activate(waiter, 'main a', tableLink(903, 4, 'ocupada'), true);
  await emulate(waiter, slow);
  await waiter.command('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  for (const width of auditWidths) {
    await sizeTables(waiter, width);
    const resumeAccount = await pauseResponse(waiter, accountPath);
    await activate(waiter, 'main button', 'Ver cuenta interna', width < 768);
    await until(`Skeleton del diálogo de cobro a ${width} px`, () => waiter.evaluate(() =>
      document.querySelector('dialog[open] [role=status]')?.textContent === 'Cargando cuenta interna…'));
    const targets = ['dialog[open]', 'dialog[open] [aria-label="Desglose de la cuenta"]',
      'dialog[open] section[aria-label="Cobro"]', 'dialog[open] fieldset legend'];
    const loading = await geometry(waiter, targets);
    assert.equal(await waiter.evaluate(() =>
      getComputedStyle(document.querySelector('dialog[open] li strong > span')).animationName), 'none');
    await resumeAccount();
    await expectText(waiter, 'dialog[open] strong', normalize(formatted));
    stable(loading, await geometry(waiter, targets), width, 'Cobro');
    await viewport(waiter, width);
    assert.ok(await waiter.evaluate(() => {
      const dialog = document.querySelector('dialog[open]');
      return dialog.scrollWidth <= dialog.clientWidth &&
        [...dialog.querySelectorAll('fieldset label')].every(label => label.getBoundingClientRect().height >= 44);
    }));
    await capture(waiter, 'cobro', width, false);
    if (width !== auditWidths.at(-1)) {
      await activate(waiter, 'dialog[open] button', 'Cerrar cuenta', width < 768);
      await until(`La cuenta se desmonta tras cerrarla a ${width} px`, () => waiter.evaluate(() =>
        ![...document.querySelectorAll('dialog h2')].some(title => title.textContent === 'Cuenta interna')));
      await expectFocus(waiter, 'section[aria-labelledby=selected-table] button');
    }
  }
  await sizeTables(waiter, 1440);
  await waiter.evaluate(() => document.querySelector('dialog[open] input[value=cash]').focus());
  await expectFocus(waiter, 'dialog[open] input[value=cash]:focus-visible');
  await key(waiter, 'ArrowUp');
  assert.ok(await waiter.evaluate(() => document.querySelector('dialog[open] input[value=card]').checked));
  await activate(waiter, 'dialog[open] button', 'Cobrar y cerrar');
  await expectText(waiter, 'dialog[open] strong', 'Venta registrada');
  await expectText(waiter, 'dialog[open] [role=status] span', 'Mesa cerrada y liberada');
  await expectText(waiter, 'dialog[open] dd', 'Tarjeta');
  await capture(waiter, 'cobro-confirmado', 1440, false);
  const closed = (await request(waiter, accountPath, 'GET', undefined, isolated)).data;
  assert.equal(closed.payment.method, 'card');
  assert.equal(closed.sale.amountMinor, account.totalMinor);
  assert.equal(closed.sale.currency, account.currency);
  assert.equal((await request(waiter, tablePath, 'GET', undefined, isolated)).data.status, 'libre');
  expectError(await request(waiter, '/indicators', 'GET', undefined, isolated), 403, 'FORBIDDEN');
  await waiter.command('Page.navigate', { url: isolated.origin + '/ventas?vista=estadisticas' });
  await expectText(waiter, 'main h1', 'Acceso denegado');

  await admin.command('Page.navigate', { url: isolated.origin + '/ventas' });
  const history = (await request(admin, '/sales', 'GET', undefined, isolated)).data;
  const sale = history.sales.find(item => item._id === closed.sale._id);
  assert.ok(sale);
  const reference = `Venta ${sale._id.slice(-8)}`;
  await expectText(admin, 'tbody td span', reference);
  assert.equal(await admin.evaluate(() => document.querySelectorAll('tbody tr').length), 2);
  await expectText(admin, '[aria-labelledby="sales-summary"] dd', '2');
  await emulate(admin, slow);
  for (const width of auditWidths) {
    const touch = width <= 768;
    await sizeTables(admin, width);
    await capture(admin, 'ventas', width);
    const detailName = await admin.evaluate(reference => [...document.querySelectorAll('tbody button')]
      .find(button => button.textContent.includes(reference)).getAttribute('aria-label'), reference);
    const resumeDetail = await pauseResponse(admin, accountPath);
    await activate(admin, 'tbody button', detailName, touch);
    await expectFocus(admin, 'dialog[open] button');
    await expectText(admin, 'dialog[open] [role=status]', 'Cargando desglose…');
    const detailTargets = ['dialog[open]', 'dialog[open] [aria-label="Desglose de la cuenta"]'];
    const detailLoading = await geometry(admin, detailTargets);
    await resumeDetail();
    await expectText(admin, 'dialog[open] strong', dish);
    stable(detailLoading, await geometry(admin, detailTargets), width, 'Detalle de venta');
    await viewport(admin, width);
    await activate(admin, 'dialog[open] button', 'Cerrar detalle', touch);

    const resumeStatistics = await pauseResponse(admin, '/indicators');
    await activate(admin, 'main nav a', 'Estadísticas', touch);
    await expectText(admin, 'main [role=status]', 'Cargando estadísticas…');
    const targets = ['[aria-labelledby="daily-sales"]', '[aria-labelledby="payment-distribution"]',
      '[aria-labelledby="top-products"]', '[aria-labelledby="sales-comparison"]'];
    const loading = await geometry(admin, targets);
    await resumeStatistics();
    await expectText(admin, '[aria-labelledby="payment-distribution"] li strong', '1');
    stable(loading, await geometry(admin, targets), width, 'Estadísticas');
    await expectText(admin, '[aria-labelledby="sales-comparison"] p', 'Se necesitan ventas en al menos dos días del período.');
    await viewport(admin, width);
    const point = await admin.evaluate(() => [...document.querySelectorAll('[aria-labelledby="daily-sales"] button')]
      .at(-1).getAttribute('aria-label'));
    await activate(admin, '[aria-labelledby="daily-sales"] button', point, touch);
    await expectText(admin, '[aria-labelledby="daily-sales"] span[aria-hidden=true]', normalize(point));
    await capture(admin, 'estadisticas', width);
    await activate(admin, 'main nav a', 'Historial', touch);
    await expectText(admin, 'tbody td span', reference);
  }

  await select(admin, '#sales-method', 'card');
  await admin.evaluate(date => {
    document.querySelector('#sales-from').value = date;
    document.querySelector('#sales-to').value = date;
  }, sale.localDate);
  await activate(admin, 'main button', 'Aplicar filtros');
  await expectText(admin, '[aria-labelledby="sales-summary"] dd', '1');
  await expectText(admin, '[aria-labelledby="sales-summary"] dd', normalize(formatted));
  await admin.evaluate(() => {
    const makeUrl = URL.createObjectURL.bind(URL);
    URL.createObjectURL = blob => {
      window.exportedCsv = blob.text();
      return makeUrl(blob);
    };
  });
  await activate(admin, 'main button', 'Descargar CSV');
  await expectText(admin, 'main [role=status]', 'Descarga iniciada');
  const csv = await admin.evaluate(() => window.exportedCsv);
  assert.ok(csv.includes(sale._id) && csv.includes('card') && csv.includes(sale.currency));
  assert.equal(csv.trim().split(/\r?\n/).length, 2);
});

test('fase 6: estadísticas con varias monedas, comparativa, vacío y error', { timeout: 45_000 }, async t => {
  const environment = await startEnvironment(t);
  const admin = await chrome.page(1024, false);
  t.after(() => admin.close());
  await login(admin, 'admin', environment);
  const indicators = (await request(admin, '/indicators')).data;
  const history = (await request(admin, '/sales')).data;
  const original = history.sales[0];
  const series = indicators.sales.series.map(({ date }, index) => ({
    date, count: index === 4 ? 1 : index === 6 ? 2 : 0,
    totals: index === 4 ? [{ currency: 'EUR', count: 1, amountMinor: '900' }]
      : index === 6 ? [{ currency: 'EUR', count: 1, amountMinor: '1200' },
        { currency: 'USD', count: 1, amountMinor: '1700' }] : [],
  }));
  const mixed = { ...indicators, sales: { count: 2, series, totals: series.at(-1).totals,
    topProducts: indicators.sales.topProducts } };
  const empty = { ...indicators, sales: { count: 0, currency: 'USD', amountMinor: '0',
    series: series.map(({ date }) => ({ date, count: 0, amountMinor: '0' })), topProducts: [] } };
  const records = [
    { ...original, currency: 'EUR', method: 'card' },
    { ...original, _id: original._id + '-2', currency: 'EUR', method: 'cash' },
    { ...original, _id: original._id + '-3', currency: 'USD', method: 'cash' },
  ];
  let mode = 'mixed';
  admin.onEvent(({ method, params }) => {
    if (method !== 'Fetch.requestPaused') return;
    const indicatorRequest = params.request.url === environment.api + '/indicators';
    const body = indicatorRequest
      ? mode === 'mixed' ? mixed : mode === 'empty' ? empty : { message: 'Indicadores temporalmente indisponibles' }
      : { ...history, sales: mode === 'mixed' ? records : [], hasNext: false };
    void admin.command('Fetch.fulfillRequest', {
      requestId: params.requestId,
      responseCode: indicatorRequest && mode === 'error' ? 500 : 200,
      responseHeaders: [
        { name: 'Content-Type', value: 'application/json' },
        { name: 'Access-Control-Allow-Origin', value: environment.origin },
        { name: 'Access-Control-Allow-Credentials', value: 'true' },
      ],
      body: Buffer.from(JSON.stringify(body)).toString('base64'),
    });
  });
  await admin.command('Fetch.enable', { patterns: [
    { urlPattern: environment.api + '/indicators' },
    { urlPattern: environment.api + '/sales?from=*' },
  ] });
  await admin.command('Page.navigate', { url: environment.origin + '/ventas?vista=estadisticas' });
  await expectText(admin, '[aria-labelledby="sales-comparison"] dd', '9,00 EUR');
  await expectText(admin, '[aria-labelledby="sales-comparison"] dd', '12,00 EUR');
  await expectText(admin, '[aria-labelledby="payment-distribution"] li:last-child strong', '1');
  await select(admin, 'select[aria-label="Moneda de las estadísticas"]', 'USD');
  await expectText(admin, '[aria-labelledby="payment-distribution"] li:last-child strong', '0');
  await expectText(admin, '[aria-labelledby="sales-comparison"] p', 'Se necesitan ventas en al menos dos días del período.');
  assert.ok(await admin.evaluate(() =>
    [...document.querySelectorAll('[aria-labelledby="daily-sales"] button')].every(button => button.ariaLabel.includes('USD'))));
  mode = 'error';
  await activate(admin, 'main button', 'Actualizar');
  await expectText(admin, 'main [role=alert]', 'Indicadores temporalmente indisponibles');
  mode = 'empty';
  await activate(admin, 'main button', 'Reintentar');
  await expectText(admin, '[aria-labelledby="daily-sales"] [role=status]', 'Sin ventas en este período.');
  await expectText(admin, '[aria-labelledby="payment-distribution"] [role=status]', 'Sin cobros registrados en el período.');
  await expectText(admin, '[aria-labelledby="top-products"] [role=status]', 'Sin platos vendidos en este período.');
  await admin.command('Fetch.disable');
  admin.onEvent(undefined);
});


test('fase 7: empleados, perfil y configuración en Chrome', { timeout: 240_000 }, async t => {
  const environment = await startEnvironment(t);
  const page = await chrome.page(1440, false);
  t.after(() => page.close());
  await login(page, 'admin', environment);
  const normal = { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 };
  const slow = { offline: false, latency: 550, downloadThroughput: 62_500, uploadThroughput: 31_250 };
  const navigate = path => page.command('Page.navigate', { url: environment.origin + path });
  const network = conditions => page.command('Network.emulateNetworkConditions', conditions);
  const resize = (width) => page.command('Emulation.setDeviceMetricsOverride', {
    width, height: width < 768 ? 800 : 1000, deviceScaleFactor: 1, mobile: width < 768,
  });
  const screens = [
    { path: '/empleados', name: 'empleados', endpoint: '/auth/employees',
      loading: 'main [data-skeleton]', ready: 'main li[data-role="admin"]', geometry: 'main dl, main section, main li' },
    { path: '/perfil', name: 'perfil', endpoint: '/auth/verify',
      loading: 'main form [type="password"]', ready: 'main [data-loading="false"] form',
      geometry: 'main header, main section, main form, main input' },
    { path: '/configuracion', name: 'configuracion', endpoint: '/restaurant-settings',
      loading: 'main form[data-skeleton]', ready: 'main form:not([data-skeleton]):not([hidden])',
      geometry: 'main form, main fieldset, main label, main button[type=submit]' },
  ];
  const rects = (selector) => page.evaluate(selector => [...document.querySelectorAll(selector)].map(node => {
    const { x, y, width, height } = node.getBoundingClientRect();
    return [x, y + scrollY, width, height];
  }), selector);
  const capture = async (view, width) => {
    const { cssContentSize } = await page.command('Page.getLayoutMetrics');
    const { data } = await page.command('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true,
      clip: { x: 0, y: 0, width, height: cssContentSize.height, scale: 1 } });
    await saveCapture(`fase-7-${view}-${width}.png`, data);
  };

  for (const width of auditWidths) {
    const mobile = width < 768;
    await resize(width);
    await page.command('Emulation.setTouchEmulationEnabled', { enabled: mobile });
    await page.command('Emulation.setEmulatedMedia', {
      features: [{ name: 'prefers-reduced-motion', value: width === 320 ? 'reduce' : 'no-preference' }],
    });
    for (const screen of screens) {
      let paused;
      await page.command('Network.enable');
      // Keep navigation and assets fast. Apply the slow network to the data request.
      await page.command('Fetch.enable', { patterns: [
        { urlPattern: environment.api + screen.endpoint, requestStage: 'Request' },
      ] });
      page.onEvent(({ method, params }) => { if (method === 'Fetch.requestPaused') paused = params.requestId; });
      await navigate(screen.path);
      await until(`Carga de ${screen.name}`, async () => paused &&
        await page.evaluate(selector => !!document.querySelector(selector)?.closest('[inert], [data-skeleton]'), screen.loading));
      await network(slow);
      await viewport(page, width);
      const skeleton = await rects(screen.geometry);
      const animation = await page.evaluate(name => {
        const node = document.querySelector(name === 'empleados' ? 'main [data-skeleton] dd' : 'main input:not([type=checkbox])');
        return getComputedStyle(node).animationName;
      }, screen.name);
      assert.equal(animation, width === 320 ? 'none' : 'bistro-skeleton');
      await page.command('Fetch.continueRequest', { requestId: paused });
      await until(`Contenido de ${screen.name}`, () => page.evaluate(selector => !!document.querySelector(selector), screen.ready));
      await page.command('Fetch.disable');
      page.onEvent(undefined);
      await network(normal);
      await viewport(page, width);
      const loaded = await rects(screen.geometry);
      assert.equal(loaded.length, skeleton.length);
      for (const [index, rectangle] of skeleton.entries()) {
        assert.ok(rectangle.every((value, dimension) => Math.abs(loaded[index][dimension] - value) <= 1),
          `${screen.name} a ${width} px: ${rectangle} → ${loaded[index]}`);
      }
      await expectFocus(page, 'main h1');
      await key(page, 'Tab');
      assert.ok(await page.evaluate(() => document.activeElement.matches('main :focus-visible')));
      if ([375, 768, 1440].includes(width)) {
        await page.evaluate(() => { document.activeElement.blur(); window.scrollTo(0, 0); });
        await capture(screen.name, width);
      }
    }
  }

  async function fill(target, selector, text) {
    await until(`Campo disponible: ${selector}`, () => target.evaluate(selector => {
      const field = document.querySelector(selector);
      if (!field || field.disabled || field.readOnly || field.closest('[inert]')) return false;
      field.focus();
      field.select();
      return document.activeElement === field;
    }, selector));
    await target.command('Input.insertText', { text });
  }
  async function block(path) {
    await page.command('Network.setBlockedURLs', { urls: [environment.api + path] });
  }
  const action = (name, touch = false) => activate(page, 'main button', name, touch);
  await resize(375);
  await page.command('Emulation.setTouchEmulationEnabled', { enabled: true });
  await navigate('/empleados');
  await until('Directorio disponible', () => page.evaluate(() => !!document.querySelector('main li[data-role="admin"]')));
  await fill(page, 'main input[type=search]', 'sin-coincidencias');
  await expectText(page, 'main .empty-state', 'Ningún empleado coincide con los filtros.');
  await fill(page, 'main input[type=search]', 'fase7');
  await action('Alta de empleado', true);
  await expectFocus(page, 'dialog input[name=email]');
  const createdEmail = 'fase7@example.test';
  const initialPassword = environment.passwords.cocina;
  await fill(page, 'dialog input[name=email]', createdEmail);
  await fill(page, 'dialog input[name=password]', initialPassword);
  await action('Crear empleado', true);
  await expectText(page, 'main [role=status]', 'Empleado creado.');
  await expectFocus(page, 'main header button');
  await action(`Editar a ${createdEmail}`, true);
  await select(page, 'dialog select[name=role]', 'cocina');
  await action('Revisar cambios');
  await expectFocus(page, 'dialog h2');
  await action('Volver a editar');
  await expectFocus(page, 'dialog select[name=role]');
  assert.equal((await request(page, '/auth/employees')).data.employees.find(person => person.email === createdEmail).role, 'camarero');
  await action('Revisar cambios');
  await action('Confirmar cambios');
  await expectText(page, 'main [role=status]', 'Cambios guardados.');
  await action(`Editar a ${createdEmail}`);
  await select(page, 'dialog[open] select[name=state]', 'false');
  await action('Revisar cambios');
  await action('Desactivar empleado', true);
  await expectText(page, 'main li[data-role=cocina] span', 'Inactivo');
  await navigate('/empleados');
  await expectText(page, 'main li[data-role=cocina] span', 'Inactivo');
  await select(page, 'main section select:first-of-type', 'cocina');
  await select(page, 'main section label:last-child select', 'false');
  await expectText(page, 'main [role=status]', '1 de 4 empleados');
  await action(`Editar a ${createdEmail}`);
  await select(page, 'dialog[open] select[name=state]', 'true');
  await action('Revisar cambios');
  await action('Confirmar cambios');
  await expectText(page, 'main .empty-state', 'Ningún empleado coincide con los filtros.');

  await navigate('/configuracion');
  await fill(page, 'main input[maxlength="120"]', 'Bistró de prueba');
  await fill(page, 'main input[type=tel]', '555 0100');
  await fill(page, 'main input[autocomplete="street-address"]', 'Calle de prueba 7');
  await select(page, 'main select:first-of-type', 'EUR');
  await select(page, 'main label:last-child select', 'Europe/Madrid');
  await activate(page, 'main label:has(input[type=checkbox])', 'LunesCerrado', true);
  await expectText(page, 'main label span', 'Abierto');
  await expectText(page, 'main [role=status]', 'Cambios pendientes de guardar.');
  await action('Guardar configuración', true);
  await expectText(page, 'main [role=status]', 'Configuración guardada.');
  await navigate('/configuracion');
  await until('Se conservaron los ajustes de los seis campos', () => page.evaluate(() =>
    document.querySelector('main input[maxlength="120"]')?.value === 'Bistró de prueba' &&
    document.querySelector('main input[type=tel]')?.value === '555 0100' &&
    document.querySelector('main input[autocomplete="street-address"]')?.value === 'Calle de prueba 7' &&
    [...document.querySelectorAll('main select')].map(control => control.value).join() === 'EUR,Europe/Madrid' &&
    [...document.querySelectorAll('main input[type=time]:enabled')].map(control => control.value).join() === '09:00,17:00'));
  for (const width of [375, 768, 1440]) {
    await resize(width);
    await capture('configuracion', width);
  }
  await resize(375);

  for (const screen of [screens[0], screens[2], screens[1]]) {
    await block(screen.endpoint);
    await navigate(screen.path);
    await until(`Error de ${screen.name}`, () => page.evaluate(() => !!document.querySelector('main [role=alert]')?.textContent.trim()));
    await block('__ninguna__');
    await action('Reintentar');
    await until(`Recuperación de ${screen.name}`, () => page.evaluate(selector => !!document.querySelector(selector), screen.ready));
  }

  for (const [role, label] of [['camarero', 'Sala'], ['cocina', 'Cocina']]) {
    const operator = await chrome.page(375, true);
    await login(operator, role, environment);
    for (const screen of [screens[0], screens[2]]) {
      await operator.command('Page.navigate', { url: environment.origin + screen.path });
      await expectText(operator, 'main h1', 'Acceso denegado');
      expectError(await request(operator, screen.endpoint), 403, 'FORBIDDEN');
      expectError(await request(operator, screen.endpoint, screen.name === 'empleados' ? 'POST' : 'PUT'), 403, 'FORBIDDEN');
    }
    await operator.command('Page.navigate', { url: environment.origin + '/perfil' });
    await expectText(operator, 'main dd', label);
    await operator.close();
  }

  await fill(page, 'main input[autocomplete=nickname]', 'Demo Bistró');
  await activate(page, 'main label:has(input[type=checkbox])', 'Mostrar mi correo en el menú', true);
  await action('Guardar preferencias');
  await expectText(page, 'main [role=status]', 'Preferencias guardadas.');
  await navigate('/perfil');
  await expectText(page, 'main header p', 'Demo Bistró');
  assert.ok(await page.evaluate(() => document.querySelector('main input[type=checkbox]').checked));
  await fill(page, '#currentPassword', environment.passwords.admin);
  await action('Mostrar contraseña actual', true);
  assert.equal(await page.evaluate(() => document.querySelector('#currentPassword').type), 'text');
  await action('Ocultar contraseña actual');
  assert.equal(await page.evaluate(() => document.querySelector('#currentPassword').type), 'password');
  await fill(page, '#newPassword', 'corta');
  await fill(page, '#confirmPassword', 'corta');
  await action('Cambiar contraseña');
  await expectFocus(page, '#newPassword');
  await expectText(page, 'main [role=alert]', 'La contraseña nueva debe tener al menos 12 caracteres y hasta 72 bytes.');
  await fill(page, '#newPassword', environment.passwords.camarero);
  await action('Cambiar contraseña');
  await expectFocus(page, '#confirmPassword');
  await expectText(page, 'main [role=alert]', 'Las contraseñas nuevas no coinciden.');
  await fill(page, '#confirmPassword', environment.passwords.camarero);
  await action('Cambiar contraseña');
  await expectFocus(page, '#login-email');
  await fill(page, '#login-email', 'fixture-admin@example.test');
  await fill(page, '#login-password', environment.passwords.camarero);
  await activate(page, 'button', 'Entrar');
  await expectText(page, 'aside a[href="/perfil"] p:first-child', 'Demo Bistró');
});
