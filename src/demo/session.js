import { createFixtures, demoRequiresKitchen, demoRoles } from './fixtures.js';
import { fail, ordersRequest, salesRequest } from './orders.js';
import { catalogRequest, settingsRequest, tablesRequest } from './resources.js';

const storageKey = 'restaurant-manager-demo-v1';
const lifetime = 60 * 60 * 1000;
const storageLimit = 800_000;
const service = ['catalog:read', 'tables:read', 'tables:operate', 'orders:read', 'orders:amounts',
  'orders:payment', 'orders:create', 'orders:edit', 'orders:cancel', 'orders:serve'];
const permissions = {
  admin: [...service, 'administration:write', 'orders:prepare', 'sales:read'],
  camarero: service,
  cocina: ['orders:read', 'orders:prepare'],
};
const transitions = [
  { from: 'pendiente', to: 'cocinando', permission: 'orders:prepare' },
  { from: 'cocinando', to: 'listo', permission: 'orders:prepare' },
  { from: 'listo', to: 'servido', permission: 'orders:serve' },
];

function route({ permit, method, store, body, ...context }, path) {
  const [resource, ...segments] = path.split('/').slice(1);
  const [key, section] = segments;
  const ctx = { permit, method, store, body, ...context };
  switch (resource) {
    case 'orders': return ordersRequest(ctx, segments);
    case 'tables': return tablesRequest(ctx, segments);
    case 'products':
    case 'categories': return catalogRequest(ctx, resource, key);
    case 'restaurant-settings': return settingsRequest(ctx, key);
    case 'indicators':
      if (method === 'get' && !key) return salesRequest(ctx, 'indicators');
      break;
    case 'sales':
      if (method === 'get') return salesRequest(ctx, key);
      break;
    case 'auth':
      if (method === 'get' && key === 'employees' && !section) {
        permit('administration:write');
        return { employees: store.employees };
      }
      if (method === 'patch' && key === 'profile' && section === 'preferences') {
        const employee = store.employees.find(row => row.id === ctx.actor);
        const displayName = typeof body.displayName === 'string' ? body.displayName.trim() : '';
        if (displayName.length > 60) fail(400, 'Usa un nombre visible de hasta 60 caracteres.');
        employee.preferences = { displayName, showEmail: Boolean(body.showEmail) };
        return { preferences: employee.preferences };
      }
      break;
  }
  fail(404, 'Esta operación no está disponible en modo demostración.');
}

export function createDemoSession(storage, now = Date.now) {
  let state;
  let isolated = false;
  let timer;

  function remove() {
    clearTimeout(timer);
    state = null;
    try { storage()?.removeItem(storageKey); } catch { /* browser storage may be disabled */ }
  }

  function save(next) {
    const data = JSON.stringify(next);
    if (data.length > storageLimit) fail(409, 'El espacio de la demostración está lleno. Reinicia la sesión.');
    try { storage()?.setItem(storageKey, data); } catch { /* the current tab can still use memory */ }
    state = next;
  }

  function scheduleExpiry() {
    clearTimeout(timer);
    timer = setTimeout(remove, Math.max(0, state.expires - now()));
  }

  function session() {
    if (state && now() >= state.expires) remove();
    if (!state) return null;
    const user = state.store.employees.find(row => row.role === state.role);
    if (!user) return null;
    const granted = permissions[state.role];
    return { demo: true, demoId: state.id, expiresAt: new Date(state.expires).toISOString(),
      user: { ...user, permissions: granted, orderTransitions: transitions.filter(({ permission }) => granted.includes(permission))
        .map(({ from, to }) => ({ from, to })) } };
  }

  return {
    get isolated() { return isolated; },
    restore() {
      if (isolated) return session();
      try {
        const raw = storage()?.getItem(storageKey);
        if (!raw) return null;
        isolated = true;
        const saved = raw.length <= storageLimit && JSON.parse(raw);
        if (saved?.id && Object.hasOwn(demoRoles, saved.role) && Number.isFinite(saved.expires) &&
            saved.expires > now() && saved.expires <= now() + lifetime && saved.store?.employees?.length === 12) {
          for (const product of saved.store.products) product.requiresKitchen ??= demoRequiresKitchen(product);
          for (const order of saved.store.orders) for (const line of order.items) {
            line.lineTotalMinor ??= line.quantity * line.unitPriceMinor;
            if (order.status === 'servido') line.servedAt ??= order.createdAt;
          }
          state = saved;
          const restored = session();
          if (restored?.user.id) {
            scheduleExpiry();
            return restored;
          }
        }
      } catch {
        // A disabled or corrupt storage area must not prevent use of the app.
      }
      remove();
      return null;
    },
    start(role, reset = false) {
      if (!Object.hasOwn(demoRoles, role)) fail(400, 'Elige un perfil de demostración.');
      const current = session();
      const timestamp = now();
      const next = current && !reset ? { ...state, role } : {
        id: crypto.randomUUID(), expires: timestamp + lifetime, role, store: createFixtures(timestamp),
      };
      isolated = true;
      save(next);
      scheduleExpiry();
      return session();
    },
    remove,
    adapter() {
      const current = session();
      return async (config) => {
        const live = session();
        if (!live || current?.demoId !== live.demoId || current.user.role !== live.user.role) {
          fail(401, 'La sesión de demostración ha cambiado o ha caducado.', 'DEMO_SESSION_INVALID');
        }
        const [path, query] = (config.url ?? '').split(/\?(.*)/s, 2);
        if (!/^\/[a-z][a-z0-9./-]*$/i.test(path) || path.includes('..')) {
          fail(404, 'Ruta no disponible en la demostración.');
        }
        if (typeof config.data === 'string' && config.data.length > 16_000) fail(413, 'La solicitud es demasiado grande.');
        const body = typeof config.data === 'string' ? JSON.parse(config.data) : config.data ?? {};
        const method = config.method;
        const write = method !== 'get';
        const store = write ? structuredClone(state.store) : state.store;
        const permit = permission => {
          if (!live.user.permissions.includes(permission)) fail(403, 'Este perfil no tiene permiso.', 'DEMO_FORBIDDEN');
        };
        const params = { ...Object.fromEntries(new URLSearchParams(query)), ...config.params };
        const result = route({ store, method, body, permit, params,
          actor: live.user.id, role: live.user.role, at: new Date(now()).toISOString() }, path);
        if (write) save({ ...state, store });
        return { data: structuredClone(result), status: 200, statusText: 'OK', headers: {}, config };
      };
    },
  };
}

export const demoSession = createDemoSession(() => window.sessionStorage);
