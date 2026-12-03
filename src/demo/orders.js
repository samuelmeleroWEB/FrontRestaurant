import { currency, dateBefore, id, localDate, orderLine, takePayment, timeZone } from './fixtures.js';

const active = ['pendiente', 'cocinando', 'listo'];
const paymentMethods = ['cash', 'card'];
const nextPreparation = { pendiente: 'cocinando', cocinando: 'listo' };
const amount = (items) => items.reduce((total, item) => total + item.lineTotalMinor, 0);
const kitchenLines = order => order.items.filter(line => line.requiresKitchen !== false);
const readyLine = line => line.preparationStatus === 'listo' && !line.servedAt;
const directReady = line => line.requiresKitchen === false && readyLine(line);
const editable = order => order.status === 'pendiente' ||
  (order.status === 'listo' && !kitchenLines(order).length);
const editableLine = line => !line.servedAt &&
  (line.requiresKitchen === false || line.preparationStatus === 'pendiente');
const locked = () => fail(409, 'No se pueden cambiar ni retirar productos en preparación, preparados o servidos.', 'ORDER_LINE_LOCKED');

function notesText(notes) {
  if (notes === undefined) return undefined;
  if (typeof notes !== 'string' || notes.length > 500) fail(400, 'Las observaciones admiten hasta 500 caracteres.');
  return notes.trim();
}

export function fail(status, message, code) {
  throw Object.assign(new Error(message), { response: { status, data: { message, code } } });
}

export function find(rows, key) {
  return rows.find(row => row._id === key) ?? fail(404, 'No se encontró el registro.');
}

export function release(table) {
  table.status = 'libre';
  delete table.opening;
}

function present(store, order, kitchen) {
  const { payment, sale: _sale, idempotencyKey: _key, ...summary } = order;
  const table = store.tables.find(table => table._id === order.table) ?? order.tableSnapshot;
  const displayTable = table && { _id: table._id, number: table.number };
  if (kitchen) {
    const { _id, notes, status, createdAt } = summary;
    return { _id, notes, status, createdAt, table: displayTable,
      items: kitchenLines(order).map(({ _id, product, productName, quantity, preparationStatus, notes }) =>
        ({ _id, product, productName, quantity, preparationStatus, notes })) };
  }
  return { ...summary, table: displayTable, pricingSource: 'snapshot',
    paymentRegistered: Boolean(payment), canEdit: !payment && editable(order), canEditItems: !payment && editable(order),
    canCancel: active.includes(order.status) };
}

function buildItems(store, lines, previous = []) {
  if (!Array.isArray(lines) || !lines.length || lines.length > 40) {
    fail(400, 'Añade entre 1 y 40 productos a la comanda.');
  }
  const seen = new Set();
  const items = lines.map(line => {
    if (!Number.isSafeInteger(line?.quantity) || line.quantity < 1 || line.quantity > 99) {
      fail(400, 'La cantidad debe ser un entero entre 1 y 99.');
    }
    if (Object.keys(line).some(key => !['product', 'lineId', 'quantity', 'notes'].includes(key)) ||
        ('product' in line) === ('lineId' in line)) fail(400, 'Revisa los campos de los productos.');
    const existing = line.lineId && previous.find(item => item._id === line.lineId);
    if ('lineId' in line && (!existing || seen.has(line.lineId))) fail(400, 'La línea no pertenece a la comanda o está repetida.');
    const productId = existing ? existing.product._id : line.product;
    const notes = notesText(line.notes) ?? existing?.notes;
    if (existing) {
      seen.add(line.lineId);
      if (!editableLine(existing) && (line.quantity !== existing.quantity || (notes ?? '') !== (existing.notes ?? ''))) locked();
      return { ...existing, notes, quantity: line.quantity, lineTotalMinor: line.quantity * existing.unitPriceMinor };
    }
    const product = store.products.find(item => item._id === productId);
    if (!product?.isAvailable) fail(409, 'El producto ya no está disponible.', 'PRODUCT_UNAVAILABLE');
    return orderLine(product, line.quantity, id('linea'), notes);
  });
  if (previous.some(line => !seen.has(line._id) && !editableLine(line))) locked();
  return items;
}

function transition(order, status, actor, at, reason) {
  order.statusHistory.push({ from: order.status, to: status, actor, at, ...(reason && { reason }) });
  order.status = status;
}

function refreshPreparation(order, actor, at) {
  const status = serviceStatus(order);
  if (order.status !== status) transition(order, status, actor, at);
}

function serviceStatus(order) {
  if (order.items.every(line => line.servedAt)) return 'servido';
  const lines = kitchenLines(order);
  if (lines.every(line => line.preparationStatus === 'listo')) return 'listo';
  return lines.some(line => line.preparationStatus !== 'pendiente') ? 'cocinando' : 'pendiente';
}

export function ordersRequest(ctx, [key, section, lineId, action]) {
  const { store, body, method, params, permit, actor, role, at } = ctx;
  permit('orders:read');
  const kitchen = role === 'cocina';
  const view = order => present(store, order, kitchen);
  if (method === 'get' && (!key || key === 'ready' || key === 'kitchen')) {
    if (key === 'ready') permit('orders:serve');
    if (key === 'kitchen') permit('orders:prepare');
    const fresh = [...store.orders].reverse();
    const list = fresh.filter(order => (!kitchen || (active.includes(order.status) && kitchenLines(order).length)) &&
      (key !== 'ready' || order.status === 'listo' || (active.includes(order.status) && order.items.some(directReady))) &&
      (key !== 'kitchen' || ['pendiente', 'cocinando'].includes(order.status)) &&
      (!params.status || (params.status === 'active' ? active.includes(order.status) : params.status === order.status)) &&
      (!params.fromDay || localDate(new Date(order.createdAt)) >= params.fromDay) &&
      (!params.throughDay || localDate(new Date(order.createdAt)) <= params.throughDay));
    if (!key && !Object.keys(params).length) return list.map(view);
    if (key) return { orders: list.reverse().map(order => {
      if (key === 'kitchen') return present(store, order, true);
      const { _id, table, status, createdAt, items } = view(order);
      return { _id, table, status, createdAt, items: items.map(({ quantity }) => ({ quantity })),
        ...(status !== 'listo' && { readyLineIds: items.filter(directReady).map(line => line._id) }) };
    }) };
    const limit = Math.max(1, Math.min(50, Number(params.limit) || 12));
    const start = params.cursor ? list.findIndex(order => order._id === params.cursor) + 1 : 0;
    const page = list.slice(start, start + limit);
    return { orders: page.map(view), nextCursor: start + limit < list.length ? page.at(-1)._id : null };
  }
  if (method === 'post' && !key) {
    permit('orders:create');
    const table = find(store.tables, body.table);
    const opening = table.opening;
    if (opening?._id !== body.opening || !opening || opening.order) {
      fail(409, 'La apertura de la mesa ha cambiado.', 'TABLE_OPENING_CONFLICT');
    }
    if (body.expectedCurrency !== undefined && body.expectedCurrency !== currency) fail(409, 'La moneda ha cambiado.', 'ORDER_CURRENCY_CHANGED');
    if (store.orders.length >= 400) fail(409, 'Se alcanzó el límite de comandas. Reinicia la demostración.');
    if (Object.keys(body).some(key => !['items', 'table', 'opening', 'expectedCurrency', 'notes'].includes(key))) {
      fail(400, 'Revisa los campos de la comanda.');
    }
    const items = buildItems(store, body.items);
    const order = { _id: id('comanda'), table: table._id, tableSnapshot: { _id: table._id, number: table.number },
      items, currency, totalMinor: amount(items), status: serviceStatus({ items }), createdAt: at,
      notes: notesText(body.notes) ?? '', editRevision: 0, statusHistory: [], editHistory: [] };
    opening.order = order._id;
    store.orders.push(order);
    return { order: view(order), message: 'Comanda creada.' };
  }

  const order = find(store.orders, key);
  if (kitchen && method === 'get' && (!active.includes(order.status) || !kitchenLines(order).length)) {
    fail(404, 'No se encontró la comanda.');
  }
  if (method === 'get' && !section) return view(order);
  if (section === 'account' && method === 'get') {
    permit('orders:amounts');
    const lines = order.status === 'cancelado' ? [] : order.items.map(({ productName, quantity, unitPriceMinor, lineTotalMinor }) =>
      ({ productName, quantity, unitPriceMinor, lineTotalMinor }));
    const awaitingDirectService = awaitsDirectService(order);
    return { lines, currency, totalMinor: amount(lines), revision: order.editRevision,
      canRegisterPayment: !awaitingDirectService && payable(store, order), canFinalizePayment: false,
      ...(awaitingDirectService && { awaitingDirectService }),
      payment: order.payment ?? null, sale: order.sale ?? null };
  }
  if (section === 'payment' && method === 'post') {
    permit('orders:payment');
    const { method: paymentMethod, idempotencyKey, accountRevision } = body;
    if (order.sale && order.idempotencyKey === idempotencyKey && order.payment.method === paymentMethod &&
        order.editRevision === accountRevision) return { payment: order.payment, sale: order.sale };
    if (awaitsDirectService(order)) fail(409, 'Confirma el servicio de los productos de sala antes de cobrar.', 'ORDER_DIRECT_SERVICE_PENDING');
    if (!payable(store, order) || order.editRevision !== accountRevision) {
      fail(409, 'La cuenta ha cambiado o ya está cobrada.', 'ORDER_STATUS_CONFLICT');
    }
    if (!paymentMethods.includes(paymentMethod) || !/^[\da-f-]{36}$/i.test(idempotencyKey ?? '')) {
      fail(400, 'El cobro simulado no es válido.');
    }
    const table = find(store.tables, order.table);
    if (table.opening?.order !== key) fail(409, 'La apertura de la mesa ha cambiado.');
    order.idempotencyKey = idempotencyKey;
    takePayment(order, paymentMethod, actor, at, id('cobro'), id('venta'));
    release(table);
    return { payment: order.payment, sale: order.sale };
  }
  if (method === 'patch' && section === 'items' && ['status', 'serve'].includes(action)) {
    const serving = action === 'serve';
    permit(serving ? 'orders:serve' : 'orders:prepare');
    if (Array.isArray(body) || (serving ? Object.keys(body).length !== 0 :
      Object.keys(body).length !== 1 || !['cocinando', 'listo'].includes(body.status))) fail(400, 'Estado de preparación no válido.');
    const line = find(order.items, lineId);
    if (serving && order.status === 'servido' && line.servedAt) return view(order);
    if (!active.includes(order.status) || (!serving && line.requiresKitchen === false) ||
        (serving ? line.preparationStatus !== 'listo' :
          line.preparationStatus !== body.status && nextPreparation[line.preparationStatus] !== body.status)) {
      fail(409, 'El estado de preparación ha cambiado.', 'ORDER_LINE_STATUS_CONFLICT');
    }
    if (serving) line.servedAt ??= at;
    else line.preparationStatus = body.status;
    refreshPreparation(order, actor, at);
    return serving ? view(order) : present(store, order, true);
  }
  if (method === 'patch' && section === 'status') {
    if (Object.keys(body).length !== 1 || !['cocinando', 'listo', 'servido'].includes(body.status)) fail(400, 'Estado no válido.');
    permit(body.status === 'servido' ? 'orders:serve' : 'orders:prepare');
    if (order.status === 'listo' && body.status === 'servido') {
      if (order.items.some(line => line.preparationStatus !== 'listo')) fail(409, 'Hay productos pendientes.');
      for (const line of order.items) line.servedAt ??= at;
      transition(order, 'servido', actor, at);
    }
    else if (body.status && nextPreparation[order.status] === body.status) {
      for (const line of kitchenLines(order)) {
        if (line.preparationStatus === 'pendiente' || line.preparationStatus === order.status) line.preparationStatus = body.status;
      }
      refreshPreparation(order, actor, at);
    } else fail(409, 'El estado de la comanda ha cambiado.', 'ORDER_STATUS_CONFLICT');
    return view(order);
  }
  if (method === 'patch' && section === 'cancel') {
    permit('orders:cancel');
    if (!active.includes(order.status) || body.expectedStatus !== order.status) {
      fail(409, 'El estado de la comanda ha cambiado.', 'ORDER_STATUS_CONFLICT');
    }
    const reason = typeof body.reason === 'string' && body.reason.trim();
    if (!reason || reason.length > 500) fail(400, 'Indica un motivo de hasta 500 caracteres.');
    transition(order, 'cancelado', actor, at, reason);
    release(find(store.tables, order.table));
    return view(order);
  }
  if (method === 'patch' && !section) {
    permit('orders:edit');
    if (!editable(order)) fail(409, 'La comanda ya no admite cambios.', 'ORDER_STATUS_CONFLICT');
    if (body.revision !== order.editRevision) fail(409, 'La comanda ha cambiado.', 'ORDER_EDIT_CONFLICT');
    if (Object.keys(body).some(key => !['items', 'notes', 'revision'].includes(key)) ||
        (!('items' in body) && !('notes' in body))) fail(400, 'Revisa los campos de edición.');
    const event = { actor, at };
    if ('items' in body) {
      const items = buildItems(store, body.items, order.items);
      if (items.length !== order.items.length || items.some((line, index) => line._id !== order.items[index]._id ||
          line.quantity !== order.items[index].quantity || (line.notes ?? '') !== (order.items[index].notes ?? ''))) {
        event.itemsBefore = order.items;
        order.items = items;
        event.itemsAfter = items;
      }
    }
    const notes = notesText(body.notes);
    if (notes !== undefined && notes !== (order.notes ?? '')) {
      event.notesBefore = order.notes;
      order.notes = notes;
      event.notesAfter = order.notes;
    }
    if (!event.itemsAfter && event.notesAfter === undefined) return view(order);
    order.totalMinor = amount(order.items);
    refreshPreparation(order, actor, at);
    order.editRevision += 1;
    order.editHistory.push(event);
    return view(order);
  }
  fail(404, 'Operación de comandas no disponible.');
}

function payable(store, order) {
  return !order.payment && [...active, 'servido'].includes(order.status) && order.totalMinor > 0 &&
    store.tables.some(table => table._id === order.table && table.opening?.order === order._id);
}

const awaitsDirectService = order => active.includes(order.status) &&
  order.items.some(line => line.requiresKitchen === false && !line.servedAt);

export function salesRequest({ store, permit, params, at }, section) {
  permit('sales:read');
  const sales = store.orders.filter(order => order.sale).map(order => order.sale)
    .sort((a, b) => b.at.localeCompare(a.at));
  if (section === 'indicators') {
    const date = localDate(new Date(at));
    const dates = Array.from({ length: 7 }, (_, index) => dateBefore(date, 6 - index));
    const recent = sales.filter(sale => sale.localDate >= dates[0] && sale.localDate <= date);
    const series = dates.map(date => {
      const daily = recent.filter(sale => sale.localDate === date);
      return { date, count: daily.length, amountMinor: String(daily.reduce((sum, sale) => sum + sale.amountMinor, 0)) };
    });
    const products = new Map();
    const orders = new Map(store.orders.map(order => [order._id, order]));
    for (const sale of recent) for (const line of orders.get(sale.order).items) {
      const productId = line.product._id;
      const product = products.get(productId) ?? { productId, name: line.productName, quantity: 0 };
      product.quantity += line.quantity;
      products.set(productId, product);
    }
    const topProducts = [...products.values()].sort((a, b) => b.quantity - a.quantity ||
      a.productId.localeCompare(b.productId)).slice(0, 5).map(product => ({ ...product, quantity: String(product.quantity) }));
    const todayOrders = store.orders.filter(order => localDate(new Date(order.createdAt)) === date);
    const { count, amountMinor } = series.at(-1);
    return { date, timeZone, sales: { count, amountMinor, currency, series, topProducts },
      orders: { count: todayOrders.filter(order => order.status !== 'cancelado').length,
        cancelled: todayOrders.filter(order => order.status === 'cancelado').length },
      occupancy: { total: store.tables.length, occupied: store.tables.filter(table => table.opening).length } };
  }
  const filtered = sales.filter(sale => (!params.method || sale.method === params.method) &&
    (!params.from || sale.localDate >= params.from) && (!params.to || sale.localDate <= params.to));
  if (section === 'export.csv') {
    const header = 'Venta,Pedido,Cobro,Mesa,Registrada por,Fecha UTC,Método,Importe en céntimos,Moneda';
    const rows = filtered.map(sale => [sale._id, sale.order, sale.payment, sale.table, sale.actor, sale.at,
      sale.method, sale.amountMinor, sale.currency].join(','));
    return [header, ...rows].join('\r\n') + '\r\n';
  }
  if (section) fail(404, 'Operación de ventas no disponible.');
  const pageSize = 10;
  const page = Math.max(1, Number(params.page) || 1);
  return { sales: filtered.slice((page - 1) * pageSize, page * pageSize),
    page, pageSize, hasNext: filtered.length > page * pageSize, timeZone };
}
