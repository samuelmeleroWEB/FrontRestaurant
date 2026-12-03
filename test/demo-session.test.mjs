import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createDemoSession } from '../src/demo/session.js';

function memory() {
  const entries = new Map();
  return {
    getItem: key => entries.get(key),
    setItem: (key, value) => entries.set(key, value),
    removeItem: key => entries.delete(key),
  };
}

const request = async (session, method, url, data, params) =>
  (await session.adapter()({ method, url, data, params })).data;

const denied = (status, code) => error => error.response?.status === status &&
  (!code || error.response?.data.code === code);

test('importes históricos, observaciones y servicio directo de Maison Granate', async t => {
  const storage = memory();
  const now = () => Date.UTC(2026, 11, 2, 15);
  const demo = createDemoSession(() => storage, now);
  const restored = createDemoSession(() => storage, now);
  t.after(() => [demo, restored].forEach(session => session.remove()));
  demo.start('camarero');
  const key = 'restaurant-manager-demo-v1';
  const old = JSON.parse(storage.getItem(key));
  const fixture = old.store.orders.find(order => order._id === 'servicio-5');
  fixture.items.forEach(line => { delete line.lineTotalMinor; });
  storage.setItem(key, JSON.stringify(old));
  restored.restore();
  const saved = await request(restored, 'get', '/orders/servicio-5');
  assert.equal(saved.totalMinor, 8060);
  assert.deepEqual(saved.items.map(line => line.lineTotalMinor), [2300, 4780, 980]);
  const write = (method, path, body) => request(restored, method, path, body);
  const get = path => write('get', path);
  const open = async (table, items) => {
    const { opening } = await write('post', `/tables/${table}/opening`);
    return (await write('post', '/orders', { table, opening: opening._id, notes: ' Alergia a frutos secos ', items })).order;
  };
  const mixed = await open('mesa-1', [{ product: 'carta-1', quantity: 1, notes: 'Sin cebolla' },
    { product: 'carta-35', quantity: 2 }]);
  const drinks = await open('mesa-3', [{ product: 'carta-31', quantity: 1 }]);
  assert.equal(drinks.status, 'listo');
  const drinksPath = '/orders/' + drinks._id;
  const payment = { method: 'cash', accountRevision: 0, idempotencyKey: crypto.randomUUID() };
  assert.equal((await get(drinksPath + '/account')).canRegisterPayment, false);
  await assert.rejects(write('post', drinksPath + '/payment', payment), denied(409, 'ORDER_DIRECT_SERVICE_PENDING'));
  const path = '/orders/' + mixed._id;
  const [dish, beer] = mixed.items;
  const patched = await write('patch', path, { revision: 0, items: [
    { lineId: dish._id, quantity: 1, notes: 'Sin cebolla ni ajo' }, { lineId: beer._id, quantity: 2 },
  ] });
  assert.equal(patched.editRevision, 1);
  const line = id => path + '/items/' + id + '/status';
  const serve = id => write('patch', path + '/items/' + id + '/serve');
  const served = await serve(beer._id);
  assert.equal(served.status, 'pendiente');
  assert.ok(served.items[1].servedAt);
  await assert.rejects(write('patch', path, { revision: 1, items: [
    { lineId: dish._id, quantity: 1 }, { lineId: beer._id, quantity: 2, notes: 'Con hielo' },
  ] }), denied(409, 'ORDER_LINE_LOCKED'));
  await assert.rejects(serve(dish._id), denied(409));
  restored.start('cocina');
  const { orders } = await get('/orders/kitchen');
  const ticket = orders.find(item => item._id === mixed._id);
  assert.equal(ticket.notes, 'Alergia a frutos secos');
  assert.deepEqual(ticket.items.map(({ notes }) => notes), ['Sin cebolla ni ajo']);
  assert.ok(!orders.some(item => item._id === drinks._id));
  await assert.rejects(write('patch', line(beer._id), { status: 'cocinando' }), denied(409));
  await assert.rejects(serve(dish._id), denied(403));
  await write('patch', line(dish._id), { status: 'cocinando' });
  await write('patch', line(dish._id), { status: 'listo' });
  restored.start('camarero');
  assert.equal((await serve(dish._id)).status, 'servido');
  assert.equal((await write('patch', `/orders/${drinks._id}/status`, { status: 'servido' })).status, 'servido');
  const { sale } = await write('post', drinksPath + '/payment', payment);
  assert.equal(sale.amountMinor, 260);
  assert.equal((await get('/tables/mesa-3')).status, 'libre');
});

test('la sesión aísla visitantes, conserva los cambios al cambiar de perfil y caduca', async t => {
  const storage = memory();
  let time = Date.UTC(2026, 11, 2, 15);
  const first = createDemoSession(() => storage, () => time);
  const other = createDemoSession(() => memory(), () => time);
  const restored = createDemoSession(() => storage, () => time);
  t.after(() => [first, other, restored].forEach(session => session.remove()));
  const visit = first.start('camarero');
  other.start('camarero');
  await request(first, 'post', '/tables/mesa-1/opening');
  assert.equal((await request(other, 'get', '/tables/mesa-1')).status, 'libre');
  const oldAdapter = first.adapter();
  assert.equal(first.start('cocina').demoId, visit.demoId);
  await assert.rejects(oldAdapter({ method: 'get', url: '/tables' }), denied(401));
  assert.deepEqual(restored.restore(), first.start('cocina'));
  await assert.rejects(request(restored, 'get', '/tables'), denied(403));
  await assert.rejects(request(restored, 'post', '/auth/login'), denied(404));
  assert.equal(restored.start('camarero').expiresAt, visit.expiresAt);
  assert.equal((await request(restored, 'get', '/tables/mesa-1')).status, 'ocupada');
  assert.notEqual(restored.start('camarero', true).demoId, visit.demoId);
  assert.equal((await request(restored, 'get', '/tables/mesa-1')).status, 'libre');
  time += 60 * 60 * 1000;
  await assert.rejects(request(restored, 'get', '/tables'), denied(401));
  assert.ok(restored.isolated);
  assert.equal(createDemoSession(() => storage, () => time).restore(), null);
});

test('datos de Maison Granate y servicio completo con precio de carta y un solo cobro', async t => {
  const demo = createDemoSession(() => null, () => Date.UTC(2026, 11, 2, 15));
  t.after(demo.remove);
  demo.start('admin');
  const get = (path, params) => request(demo, 'get', path, undefined, params);
  const write = (method, path, body) => request(demo, method, path, body);
  const [tables, products, categories, employees, indicators] = await Promise.all([
    get('/tables'), get('/products'), get('/categories'), get('/auth/employees'), get('/indicators'),
  ]);
  assert.deepEqual([tables.length, products.length, categories.length, employees.employees.length], [20, 40, 8, 12]);
  assert.equal(new Set(products.map(product => product.demoPhoto)).size, 40);
  assert.equal(indicators.sales.series.length, 7);
  assert.equal(indicators.sales.topProducts.length, 5);
  const history = await get('/sales/export.csv');
  const days = new Set(history.match(/^.+?\d{4}-\d{2}-\d{2}(?=T)/gm).map(row => row.slice(-10)));
  assert.equal(days.size, 30);
  const firstDay = await get('/sales?from=2026-11-02&to=2026-11-02', { page: 1 });
  assert.ok(firstDay.sales.length > 0 && firstDay.sales.every(sale => sale.localDate === '2026-11-02'));
  await assert.rejects(write('put', '/products/carta-1', { name: 'Plato', price: 4.001 }), denied(400));
  await assert.rejects(write('put', '/products/carta-1', { name: 'Plato', price: 4, image: 'blob' }), denied(403));

  demo.start('camarero');
  const table = '/tables/mesa-1';
  const [first, second] = await Promise.allSettled([
    write('post', table + '/opening'), write('post', table + '/opening'),
  ]);
  assert.equal(first.status, 'fulfilled');
  assert.equal(second.reason.response.data.code, 'TABLE_OCCUPIED');
  const form = { table: 'mesa-1', opening: first.value.opening._id, expectedCurrency: 'EUR',
    items: [{ product: 'carta-1', quantity: 0.5 }] };
  await assert.rejects(write('post', '/orders', form), denied(400));
  form.items[0].quantity = 2;
  form.items[0].unitPriceMinor = 1;
  await assert.rejects(write('post', '/orders', form), denied(400));
  delete form.items[0].unitPriceMinor;
  const { order } = await write('post', '/orders', form);
  const path = '/orders/' + order._id;
  assert.equal(order.totalMinor, 1960);
  await assert.rejects(write('post', '/orders', form), denied(409));
  await assert.rejects(write('patch', path + '/status', { status: 'servido' }), denied(409));
  await assert.rejects(get('/sales'), denied(403));

  demo.start('cocina');
  const line = path + '/items/' + order.items[0]._id + '/status';
  const ticket = (await get('/orders/kitchen')).orders.find(ticket => ticket._id === order._id);
  assert.equal(ticket.items[0].unitPriceMinor, undefined);
  await assert.rejects(get(path + '/account'), denied(403));
  await assert.rejects(write('patch', line, { status: 'listo' }), denied(409));
  await write('patch', line, { status: 'cocinando' });
  assert.equal((await write('patch', line, { status: 'listo' })).status, 'listo');

  demo.start('camarero');
  await write('patch', path + '/status', { status: 'servido' });
  const payload = { method: 'cash', accountRevision: 0, idempotencyKey: crypto.randomUUID() };
  const [paid, retried] = await Promise.all([write('post', path + '/payment', payload), write('post', path + '/payment', payload)]);
  assert.deepEqual(paid, retried);
  await assert.rejects(write('post', path + '/payment', { ...payload, idempotencyKey: crypto.randomUUID() }), denied(409));
  assert.equal((await get(table)).status, 'libre');
  demo.start('admin');
  assert.deepEqual((await get('/sales', { from: '2026-12-02' })).sales, [paid.sale]);
});

test('las operaciones administrativas y de mesa modifican solo el estado de la demo', async t => {
  const demo = createDemoSession(() => null, () => Date.UTC(2026, 11, 2, 15));
  t.after(demo.remove);
  demo.start('admin');
  const get = path => request(demo, 'get', path);
  const write = (method, path, body) => request(demo, method, path, body);
  const category = await write('post', '/categories', { name: 'Sugerencias' });
  const product = await write('post', '/products', { name: 'Pan de la casa', category: category._id,
    price: 4.50, allergens: ['Gluten'], isAvailable: true });
  await assert.rejects(write('delete', '/categories/' + category._id), denied(409));
  assert.equal((await write('delete', '/products/' + product._id)).archived, false);
  await write('delete', '/categories/' + category._id);
  assert.equal((await write('delete', '/products/carta-1')).archived, true);
  assert.equal((await get('/products')).find(item => item._id === 'carta-1').isAvailable, false);

  const { settings } = await get('/restaurant-settings');
  await write('put', '/restaurant-settings', { ...settings, name: 'Maison Granate · Sala' });
  assert.equal((await get('/restaurant-settings/operation')).name, 'Maison Granate · Sala');
  await assert.rejects(write('patch', '/auth/employees/equipo-1', { isActive: false }), denied(404));
  await write('patch', '/auth/profile/preferences', { displayName: 'Clara · Dirección', showEmail: false });
  assert.equal(demo.start('admin').user.preferences.displayName, 'Clara · Dirección');

  const newTable = await write('post', '/tables', { number: 30, capacity: 4, zone: 'Terraza' });
  const table = '/tables/' + newTable._id;
  const opened = await write('post', table + '/opening');
  const path = table + '/opening/' + opened.opening._id;
  await write('patch', path + '/assignment', { waiter: 'equipo-3' });
  const transferred = await write('post', path + '/transfer', { destination: 'mesa-1' });
  assert.equal(transferred.opening.waiter._id, 'equipo-3');
  assert.equal((await get(table)).status, 'libre');
  await write('delete', '/tables/mesa-1/opening/' + transferred.opening._id);
  await write('delete', table);
  const tables = await get('/tables');
  const activeWaiters = new Set((await get('/tables/waiters')).map(row => row._id));
  assert.equal(tables.length, 20);
  assert.ok(tables.filter(row => row.opening).every(row => activeWaiters.has(row.opening.waiter._id)));
});
