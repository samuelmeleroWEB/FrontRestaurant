export const teamRoles = { admin: 'Administración', camarero: 'Sala', cocina: 'Cocina' };

export function initialsFor(name, email) {
  const words = (name || email?.split('@')[0] || '').match(/[\p{L}\p{N}]+/gu) ?? [];
  return words.slice(0, 2).map(word => [...word][0]).join('').toLocaleUpperCase('es') || '–';
}
