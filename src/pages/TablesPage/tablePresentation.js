export const zoneOf = (table) => table.zone?.trim() || '';
export const capacityLabel = (capacity) => capacity == null ? 'Capacidad sin indicar'
  : capacity === 1 ? '1 plaza' : `${capacity} plazas`;
