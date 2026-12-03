export const can = (user, permission) => user?.permissions?.includes(permission) ?? false;

export const views = {
  profile: { path: '/perfil', label: 'Mi perfil' },
  home: { path: '/', permission: 'orders:read', label: 'Inicio' },
  ready: { path: '/pedidos/listos', permission: 'orders:serve', label: 'Listos para servir' },
  kitchen: { path: '/cocina', permission: 'orders:prepare', label: 'Cocina' },
  menu: { path: '/menu', permission: 'catalog:read', label: 'Menú' },
  categories: { path: '/categorias', permission: 'administration:write', label: 'Categorías' },
  sales: { path: '/ventas', permission: 'sales:read', label: 'Ventas' },
  employees: { path: '/empleados', permission: 'administration:write', label: 'Empleados' },
  restaurantSettings: { path: '/configuracion', permission: 'administration:write', label: 'Configuración' },
  tables: { path: '/mesas', permission: 'tables:read', label: 'Mesas' },
  tableAdmin: { path: '/mesas/administrar', permission: 'administration:write', label: 'Administrar mesas' },
};
