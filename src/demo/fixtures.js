import { menu } from './menu.js';

export const demoRoles = {
  admin: 'Administrador',
  camarero: 'Camarero',
  cocina: 'Cocinero',
};
export const demoLanding = role => ({ admin: '/', camarero: '/mesas', cocina: '/cocina' })[role] ?? '/';

const staff = [
  ['Clara Montes', 'admin'], ['Nicolás Valle', 'admin'],
  ['Inés Robles', 'camarero'], ['Leo Marín', 'camarero'], ['Vera Sáez', 'camarero'],
  ['Hugo Pardo', 'camarero'], ['Mara Oliva', 'camarero'], ['Bruno Vidal', 'camarero'],
  ['Alba Ríos', 'cocina'], ['Mateo Soler', 'cocina'], ['Nora Fábregas', 'cocina'], ['Iván Acosta', 'cocina'],
];

export const timeZone = 'Europe/Madrid';
export const currency = 'EUR';
const dateFormat = new Intl.DateTimeFormat('sv-SE', { dateStyle: 'short', timeZone });
export const localDate = (date = new Date()) => dateFormat.format(date);
export const dateBefore = (date, days) => {
  const day = new Date(date + 'T12:00:00Z');
  day.setUTCDate(day.getUTCDate() - days);
  return day.toISOString().slice(0, 10);
};

export const id = (kind) => kind + '-' + crypto.randomUUID();

export const demoRequiresKitchen = product => !/^carta-(31|32|35|3[6-9]|40)$/.test(product._id);

export function orderLine(product, quantity, lineId, notes) {
  const unitPriceMinor = Math.round(product.price * 100);
  const requiresKitchen = product.requiresKitchen !== false;
  return {
    _id: lineId, product: { _id: product._id, name: product.name },
    productName: product.name, quantity, unitPriceMinor, lineTotalMinor: quantity * unitPriceMinor,
    requiresKitchen, notes, preparationStatus: requiresKitchen ? 'pendiente' : 'listo',
  };
}

export function takePayment(order, method, actor, at, paymentId, saleId) {
  const amounts = { amountMinor: order.totalMinor, currency, actor, at };
  order.payment = { _id: paymentId, order: order._id, method, ...amounts };
  order.sale = { _id: saleId, order: order._id, payment: paymentId, table: order.table,
    ...amounts, method, timeZone, localDate: localDate(new Date(at)) };
  order.statusHistory.push({ from: order.status, to: 'cerrado', actor, at });
  order.status = 'cerrado';
}

export function createFixtures(now) {
  const employees = staff.map(([displayName, role], index) => {
    const slug = displayName.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().replace(' ', '.');
    return { id: 'equipo-' + (index + 1), role, isActive: index !== 7,
      email: slug + '@maison-granate.example', preferences: { displayName, showEmail: false } };
  });
  const tables = Array.from({ length: 20 }, (_, index) => ({
    _id: 'mesa-' + (index + 1), number: index + 1, capacity: [2, 4, 4, 6, 2, 4, 6, 8][index % 8],
    zone: index < 12 ? 'Salón principal' : index < 18 ? 'Terraza' : 'Reservado', status: 'libre',
  }));
  const categories = menu.map(([name], index) => ({ _id: 'categoria-' + (index + 1), name }));
  const products = menu.flatMap(([, items], category) =>
    items.map(([name, minor, description, allergens], index) => {
      const number = category * 5 + index + 1;
      const _id = 'carta-' + number;
      return { _id, name, price: minor / 100, description, allergens, requiresKitchen: demoRequiresKitchen({ _id }),
        category: categories[category]._id, isAvailable: true, demoPhoto: number };
    }));
  const orders = [];
  const today = localDate(new Date(now));
  const settings = { name: 'Maison Granate', address: 'Pasaje del Granate, 12 · Madrid', phone: '',
    currency, timeZone, hours: ['12:30', '12:30', '12:30', '12:30', '12:30', '12:00', '12:00']
      .map((opens, index) => ({ opens, closes: index < 4 ? '23:00' : '23:45' })) };

  function makeOrder(table, index, picks, status, at) {
    const orderId = 'servicio-' + index;
    const items = picks.map(([product, quantity], line) => ({
      ...orderLine(products[product], quantity, orderId + '-' + line),
      preparationStatus: ['servido', 'cerrado', 'listo'].includes(status) ||
        products[product].requiresKitchen === false ? 'listo' : status,
      ...(['servido', 'cerrado'].includes(status) && { servedAt: at }),
    }));
    const totalMinor = items.reduce((sum, item) => sum + item.unitPriceMinor * item.quantity, 0);
    const states = ['pendiente', 'cocinando', 'listo', 'servido'];
    const statusHistory = states.slice(1, states.indexOf(status) + 1).map((to, step) => ({
      from: states[step], to, at: new Date(Date.parse(at) + (step + 1) * 60_000).toISOString(),
    }));
    const order = { _id: orderId, table: table._id, items, status, currency, totalMinor,
      createdAt: at, editRevision: 0, notes: '', statusHistory, editHistory: [] };
    orders.push(order);
    return order;
  }

  // The recurring lunch and dinner service keeps the mix stable across resets.
  for (let day = 30; day >= 1; day--) {
    const date = dateBefore(today, day);
    const volumes = [6, 7, 5, 8, 10, 12, 9];
    for (let ticket = 0; ticket < volumes[day % 7]; ticket++) {
      const serial = day * 12 + ticket;
      const table = tables[(serial * 7) % tables.length];
      const picks = [[serial % 10, 1 + (serial % 2)], [10 + serial % 15, 2], [30 + serial % 10, 2]];
      if (ticket % 3 !== 2) picks.push([25 + serial % 5, 1 + (ticket % 2)]);
      const hour = ticket % 2 ? 19 + ticket % 3 : 12 + ticket % 3;
      const closed = new Date(date + 'T' + String(hour).padStart(2, '0') + ':34:00Z');
      const opened = new Date(closed.getTime() - (38 + ticket * 2) * 60_000).toISOString();
      const order = makeOrder(table, serial, picks, 'servido', opened);
      takePayment(order, ticket % 4 === 0 ? 'cash' : 'card', employees[2 + ticket % 5].id,
        closed.toISOString(), 'cobro-' + serial, 'venta-' + serial);
    }
  }
  ['pendiente', 'cocinando', 'listo', 'servido', 'pendiente', 'cocinando'].forEach((status, index) => {
    const table = tables[[1, 3, 5, 8, 13, 18][index]];
    const waiter = employees[2 + index % 5];
    const at = new Date(now - (6 + index * 4) * 60_000).toISOString();
    const order = makeOrder(table, index + 1, [[index, 2], [10 + index * 2, 2], [30 + index, 2]], status, at);
    if (index === 1) order.items[0].preparationStatus = 'listo';
    table.status = 'ocupada';
    table.opening = { _id: 'apertura-' + (index + 1), table: table._id,
      waiter: { _id: waiter.id, email: waiter.email }, order: order._id, openedAt: at };
  });
  return { products, categories, employees, tables, orders, settings };
}
