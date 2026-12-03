import { createElement, useState } from 'react';
import api from '../../api/axios';
import { ProductRanking, SalesChart } from '../HomePage/SalesTrends';
import { formatMinorAmount } from '../../utils/orderMoney';
import { paymentMethods } from '../../utils/saleDisplay';
import { usePolling } from '../../utils/usePolling';
import styles from './SalesPage.module.css';

const dateFormat = new Intl.DateTimeFormat('es-ES', { dateStyle: 'medium', timeZone: 'UTC' });
const quantityFormat = new Intl.NumberFormat('es-ES');
const formatDate = date => dateFormat.format(new Date(date + 'T00:00:00Z'));
const rangeFor = sales => ({ from: sales.series[0].date, to: sales.series.at(-1).date });

async function fetchMethods(path, options) {
  const methods = new Map();
  const seen = new Set();
  let page = 1;
  let hasNext;
  do {
    const { data } = await api.get(path, { ...options, params: { page } });
    for (const sale of data.sales) {
      if (seen.has(sale._id)) continue;
      seen.add(sale._id);
      const byMethod = methods.get(sale.currency) ?? new Map();
      byMethod.set(sale.method, (byMethod.get(sale.method) ?? 0) + 1);
      methods.set(sale.currency, byMethod);
    }
    hasNext = data.hasNext;
    page++;
  } while (hasNext);
  return { data: methods };
}

function MethodBars({ counts, total, loading }) {
  return (
    <ul className={styles.distribution} aria-hidden={loading || undefined}>
      {Object.entries(paymentMethods).map(([method, { label, Icon }]) => {
        const count = counts?.get(method) ?? 0;
        return (
          <li key={method}>
            <span>{createElement(Icon, { size: 18, 'aria-hidden': true })}{label}</span>
            <strong>{loading ? <span className={styles.bar} /> : quantityFormat.format(count)}</strong>
            <div className={styles.track} data-method={method} aria-hidden="true">
              {loading ? <span className={styles.bar} /> : <span style={{ width: `${count / total * 100}%` }} />}
            </div>
          </li>
        );
      })}
    </ul>
  );
}

function PaymentDistribution({ path, currency, expectedCount }) {
  const { data, loading, error, refresh } = usePolling(
    path, 'No se pudo cargar la distribución de métodos.', { periodic: false, fetchData: fetchMethods },
  );
  const counts = data?.get(currency) ?? new Map();
  const total = [...counts.values()].reduce((sum, count) => sum + count, 0);
  const inconsistent = !loading && total !== expectedCount;

  return (
    <section className={styles.statPanel} aria-labelledby="payment-distribution" aria-busy={loading}>
      <h3 id="payment-distribution">Métodos de pago</h3>
      <p>Distribución por número de ventas{currency && ` · ${currency}`}</p>
      {loading && <p className={styles.srOnly} role="status">Cargando métodos de pago…</p>}
      {error || inconsistent ? <div>
        <p role="alert">{error ?? 'Las ventas cambiaron durante la consulta. Actualiza las estadísticas.'}</p>
        {error && <button type="button" onClick={() => refresh()}>Reintentar métodos</button>}
      </div> : !loading && !total ? <p role="status">Sin cobros registrados en el período.</p> :
        <MethodBars counts={counts} total={total} loading={loading} />}
    </section>
  );
}

function Comparison({ series, currency, loading, error }) {
  const active = series.filter(day => day.count > 0).slice(-2);
  return (
    <section className={styles.statPanel} aria-labelledby="sales-comparison" aria-busy={loading}>
      <h3 id="sales-comparison">Comparativa diaria</h3>
      <p>Los dos últimos días con ventas{currency && ` · ${currency}`}</p>
      {loading || active.length === 2 ? (
        <dl className={styles.comparison} aria-hidden={loading || undefined}>
          {(loading ? [null, null] : active).map((day, index) => (
            <div key={day?.date ?? index}>
              <dt>{day ? <time dateTime={day.date}>{formatDate(day.date)}</time> : <span className={styles.bar} />}</dt>
              <dd>{day ? formatMinorAmount(day.amountMinor, currency) : <span className={styles.bar} />}</dd>
            </div>
          ))}
        </dl>
      ) : <p>{error ? 'Comparativa no disponible.' : 'Se necesitan ventas en al menos dos días del período.'}</p>}
    </section>
  );
}

export default function SalesStatistics() {
  const { data, loading, error, refresh, now } = usePolling(
    '/indicators', 'No se pudieron cargar las estadísticas.', { periodic: false },
  );
  const [currencyChoice, setCurrencyChoice] = useState('');
  const sales = error ? null : data?.sales;
  const currencies = sales?.currency ? [sales.currency] : [...new Set(
    (sales?.series ?? []).flatMap(day => day.totals.map(({ currency }) => currency)),
  )].sort();
  const currency = currencies.includes(currencyChoice) ? currencyChoice : currencies[0];
  const series = sales?.currency ? sales.series : (sales?.series ?? []).map(day => {
    const amount = day.totals.find(item => item.currency === currency);
    return { date: day.date, count: amount?.count ?? 0, amountMinor: amount?.amountMinor ?? '0' };
  });
  const range = sales && rangeFor(sales);

  return (
    <section className={styles.statistics} aria-labelledby="statistics-period">
      <div className={styles.sectionHeading}>
        <div>
          <h2 id="statistics-period">Balance del período</h2>
          <p>{range ? `${formatDate(range.from)} – ${formatDate(range.to)}` : 'Últimos 7 días'}</p>
        </div>
        <div className={styles.statActions}>
          {currencies.length > 1 && <select aria-label="Moneda de las estadísticas" value={currency}
            onChange={event => setCurrencyChoice(event.target.value)}>
            {currencies.map(code => <option key={code}>{code}</option>)}
          </select>}
          <button type="button" disabled={loading} onClick={() => refresh(true)}>{error ? 'Reintentar' : 'Actualizar'}</button>
        </div>
      </div>
      {loading && <p className={styles.srOnly} role="status">Cargando estadísticas…</p>}
      {error && <p className={styles.statisticsError} role="alert">{error}</p>}
      <div className={styles.analysisGrid}>
        <SalesChart key={currency} sales={sales && { currency, series }} loading={loading} error={Boolean(error)} sharedCurrency />
        {range ? (
          <PaymentDistribution key={now} currency={currency}
            expectedCount={series.reduce((sum, day) => sum + day.count, 0)}
            path={`/sales?${new URLSearchParams(range)}`} />
        ) : <section className={styles.statPanel} aria-labelledby="payment-distribution" aria-busy={loading}>
          <h3 id="payment-distribution">Métodos de pago</h3>
          <p>Distribución por número de ventas</p>
          {loading ? <MethodBars loading /> : <p>Distribución no disponible.</p>}
        </section>}
        <ProductRanking ranking={sales?.topProducts ?? []} loading={loading} error={Boolean(error)}
          scope={currencies.length > 1 ? 'Unidades vendidas en todas las monedas' : 'Unidades vendidas en el período'} />
        <Comparison series={series} currency={currency} loading={loading} error={error} />
      </div>
    </section>
  );
}
