import { currency, id, timeZone } from './fixtures.js';
import { fail, find, release } from './orders.js';

function boundedText(value, max, required = false) {
  const text = typeof value === 'string' ? value.trim() : '';
  if ((required && !text) || text.length > max) fail(400, 'Revisa la longitud de los campos.');
  return text;
}

function updateResource(rows, key, method, values, kind, max) {
  if (method === 'post' && !key) {
    if (rows.length >= max) fail(409, 'Se alcanzó el límite de registros de la demostración.');
    const row = { _id: id(kind), ...values };
    rows.push(row);
    return row;
  }
  if (method === 'put' && key) return Object.assign(find(rows, key), values);
  fail(404, 'Operación no disponible.');
}

export function catalogRequest({ store, body, method, permit }, resource, key) {
  permit('catalog:read');
  const rows = store[resource];
  const isProduct = resource === 'products';
  const populate = row => isProduct
    ? { ...row, category: store.categories.find(category => category._id === row.category) ?? null } : row;
  if (method === 'get' && !key) return rows.map(populate);
  permit('administration:write');
  if (method === 'delete' && key) {
    const row = find(rows, key);
    if (isProduct) {
      const archived = store.orders.some(order => order.items.some(line => line.product._id === key));
      if (archived) row.isAvailable = false;
      else rows.splice(rows.indexOf(row), 1);
      return { archived, message: archived ? 'Plato archivado' : 'Plato eliminado' };
    }
    if (store.products.some(product => product.category === key)) fail(409, 'La categoría contiene productos.');
    rows.splice(rows.indexOf(row), 1);
    return { message: 'Categoría eliminada.' };
  }
  const name = boundedText(body.name, 120, true);
  if (!isProduct) {
    if (rows.some(row => row._id !== key && row.name.toLowerCase() === name.toLowerCase())) {
      fail(409, 'Ya existe una categoría con ese nombre.');
    }
    return updateResource(rows, key, method, { name }, 'categoria', 24);
  }
  if ('image' in body) fail(403, 'La demostración usa las imágenes de la carta de ejemplo.');
  const cents = Math.round(body.price * 100);
  if (!Number.isFinite(body.price) || body.price < 0 || body.price !== cents / 100 || cents > 999_999) {
    fail(400, 'Usa un precio entre 0 y 9999,99 con hasta dos decimales.');
  }
  if (!Array.isArray(body.allergens) || body.allergens.length > 20) fail(400, 'Revisa los alérgenos.');
  if ('requiresKitchen' in body && typeof body.requiresKitchen !== 'boolean') {
    fail(400, 'Indica si el producto requiere preparación en cocina.');
  }
  const category = body.category ? find(store.categories, body.category)._id : find(rows, key).category;
  return populate(updateResource(rows, key, method, { name, price: body.price, category,
    description: boundedText(body.description, 500), allergens: body.allergens.map(value => boundedText(value, 60, true)),
    isAvailable: Boolean(body.isAvailable),
    ...(body.requiresKitchen !== undefined && { requiresKitchen: body.requiresKitchen }) }, 'carta', 80));
}

export function tablesRequest({ store, body, method, permit, actor, at }, [key, section, openingId, action]) {
  const { tables, employees } = store;
  permit('tables:read');
  const waiters = () => employees.filter(row => row.isActive && row.role === 'camarero')
    .map(({ id, email }) => ({ _id: id, email }));
  if (method === 'get') {
    if (!key) return [...tables].sort((a, b) => a.number - b.number);
    if (key === 'waiters') {
      permit('tables:operate');
      return waiters();
    }
    if (!section) return find(tables, key);
  }
  if (section === 'opening') {
    permit('tables:operate');
    const table = find(tables, key);
    const { opening } = table;
    if (method === 'post' && !openingId) {
      if (opening) fail(409, 'La mesa ya está ocupada.', 'TABLE_OCCUPIED');
      table.opening = { _id: id('apertura'), table: key, openedAt: at,
        waiter: waiters().find(row => row._id === actor) ?? null, order: null };
      table.status = 'ocupada';
      return table;
    }
    if (!opening || opening._id !== openingId) fail(409, 'La apertura de la mesa ha cambiado.', 'TABLE_OPENING_CONFLICT');
    if (method === 'patch' && action === 'assignment') {
      opening.waiter = find(waiters(), body.waiter);
      return table;
    }
    if (method === 'post' && action === 'transfer') {
      const destination = find(tables, body.destination);
      if (destination.opening) fail(409, 'La mesa de destino ya está ocupada.', 'TABLE_OCCUPIED');
      destination.opening = { ...opening, table: destination._id };
      destination.status = 'ocupada';
      if (opening.order) find(store.orders, opening.order).table = destination._id;
      release(table);
      return destination;
    }
    if (method === 'delete' && !action) {
      if (opening.order) fail(409, 'Cierra la comanda antes de liberar la mesa.');
      release(table);
      return table;
    }
    fail(404, 'Operación de mesa no disponible.');
  }
  permit('administration:write');
  if (method === 'delete' && key) {
    const table = find(tables, key);
    if (table.opening || store.orders.some(order => order.table === key)) fail(409, 'La mesa tiene referencias de servicio.');
    tables.splice(tables.indexOf(table), 1);
    return { message: 'Mesa eliminada.' };
  }
  const { number, capacity } = body;
  if (!Number.isSafeInteger(number) || number < 1 || number > 999 ||
      !Number.isSafeInteger(capacity) || capacity < 1 || capacity > 30) fail(400, 'Revisa el número y la capacidad.');
  if (tables.some(row => row._id !== key && row.number === number)) fail(409, 'Ese número de mesa ya existe.');
  return updateResource(tables, key, method, { number, capacity, zone: boundedText(body.zone, 80),
    ...(!key ? { status: 'libre' } : {}) }, 'mesa', 40);
}

export function settingsRequest({ store, body, method, permit, role }, key) {
  if (key === 'operation' && method === 'get') {
    permit('orders:read');
    const { name, hours } = store.settings;
    return { name, hours, timeZone, configured: true, ...(role !== 'cocina' && { currency }) };
  }
  permit('administration:write');
  if (method === 'get' && !key) {
    return { settings: store.settings, configured: true, options: { currencies: [currency], timeZones: [timeZone] } };
  }
  if (method === 'put' && !key) {
    const validTime = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
    if (body.currency !== currency || body.timeZone !== timeZone || !Array.isArray(body.hours) ||
        body.hours.length !== 7 || body.hours.some(day => day !== null &&
          (!validTime.test(day?.opens) || !validTime.test(day?.closes) || day.opens === day.closes))) {
      fail(400, 'Revisa los horarios y la configuración regional de la demostración.');
    }
    const name = boundedText(body.name, 120, true);
    const address = boundedText(body.address, 240);
    const phone = boundedText(body.phone, 40);
    store.settings = { name, address, phone, currency, timeZone,
      hours: body.hours.map(day => day && ({ opens: day.opens, closes: day.closes })) };
    return { settings: store.settings, configured: true };
  }
  fail(404, 'Operación de configuración no disponible.');
}
