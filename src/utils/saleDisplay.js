import { Banknote, CreditCard } from 'lucide-react';

export const paymentMethods = {
  cash: { label: 'Efectivo', Icon: Banknote },
  card: { label: 'Tarjeta', Icon: CreditCard },
};

export const paymentLabel = method => paymentMethods[method]?.label ?? method ?? '—';
export const saleDate = (sale, fallback) => new Intl.DateTimeFormat('es-ES', {
  timeZone: sale.timeZone ?? fallback, dateStyle: 'short', timeStyle: 'medium',
}).format(new Date(sale.at));
