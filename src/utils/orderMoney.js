const legacyFormatter = new Intl.NumberFormat('es-ES', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 20,
  maximumSignificantDigits: 21,
  roundingPriority: 'morePrecision',
});

export function formatMinorAmount(amount, currency) {
  if ((typeof amount === 'number' && !Number.isSafeInteger(amount)) ||
      !/^-?\d+$/.test(String(amount)) || !/^[A-Z]{3}$/.test(currency ?? '')) {
    return 'Importe desconocido';
  }
  const sign = String(amount).startsWith('-') ? '-' : '';
  const digits = String(amount).slice(sign.length).padStart(3, '0');
  const decimal = `${sign}${digits.slice(0, -2)}.${digits.slice(-2)}`;
  return new Intl.NumberFormat('es-ES', { style: 'currency', currency, currencyDisplay: 'code' }).format(decimal);
}

export function formatOrderTotal(order) {
  if (order.pricingSource === 'snapshot') return formatMinorAmount(order.totalMinor, order.currency);
  const legacyTotal = order.totalAmount ?? order.total;
  if (!Number.isFinite(legacyTotal)) return 'Importe desconocido';
  return `${legacyFormatter.format(legacyTotal)} (moneda desconocida)`;
}
