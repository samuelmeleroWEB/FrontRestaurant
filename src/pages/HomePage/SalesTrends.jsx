import { useState } from 'react';
import { formatMinorAmount } from '../../utils/orderMoney';
import styles from './RestaurantIndicators.module.css';

const shortDate = new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'numeric', timeZone: 'UTC' });
const longDate = new Intl.DateTimeFormat('es-ES', { dateStyle: 'long', timeZone: 'UTC' });
const compactNumber = new Intl.NumberFormat('es-ES', { notation: 'compact', maximumFractionDigits: 2 });
const quantityFormat = new Intl.NumberFormat('es-ES');
const dailySlots = Array.from({ length: 7 }, (_, index) => index);
const rankingSlots = Array.from({ length: 5 }, (_, index) => index);
const dateAt = day => new Date(day.date + 'T00:00:00Z');

export function SalesChart({ sales, loading, error, sharedCurrency = false }) {
  const [chosenCurrency, setChosenCurrency] = useState('');
  const [activeDay, setActiveDay] = useState(null);
  const series = sales?.series ?? [];
  const currencies = sales?.currency ? [sales.currency] :
    [...new Set(series.flatMap(day => day.totals.map(({ currency }) => currency)))].sort();
  const currency = currencies.includes(chosenCurrency) ? chosenCurrency : currencies[0];
  const amounts = series.map(day => BigInt(day.totals
    ? day.totals.find(total => total.currency === currency)?.amountMinor ?? 0
    : day.amountMinor));
  const peak = amounts.reduce((max, amount) => amount > max ? amount : max, 0n);
  const midpoint = (peak + 1n) / 2n;
  const ceiling = midpoint * 2n;
  const pointLabel = index =>
    `${longDate.format(dateAt(series[index]))} · ${formatMinorAmount(amounts[index], currency)}`;
  const hasSales = series.some(day => day.count);

  return (
    <section className={styles.panel} aria-labelledby="daily-sales">
      <div className={styles.panelHeading}>
        <div>
          <h3 id="daily-sales">Evolución de ventas</h3>
          <p>{sharedCurrency ? 'Importes diarios de cierre' : 'Últimos 7 días · Importes de cierre'}</p>
        </div>
        <div className={styles.currency}>
          {!sharedCurrency && currencies.length > 1
            ? <select aria-label="Moneda del gráfico" value={currency} onChange={event => {
              setChosenCurrency(event.target.value);
              setActiveDay(null);
            }}>
              {currencies.map(code => <option key={code}>{code}</option>)}
            </select>
            : loading ? <span className={styles.skeleton} aria-hidden="true" /> : currency}
        </div>
      </div>
      <div className={styles.chart} onKeyDown={event => {
        if (event.key === 'Escape') setActiveDay(null);
      }}>
        <div className={styles.tooltip}>
          {loading && <span className={styles.skeleton} aria-hidden="true" />}
          {series[activeDay] && <span aria-hidden="true">{pointLabel(activeDay)}</span>}
          {!loading && !error && !hasSales && activeDay === null && <span role="status">Sin ventas en este período.</span>}
          {error && <span>Ventas no disponibles.</span>}
        </div>
        <div className={styles.axis} aria-hidden="true">
          {[ceiling, midpoint, 0n].map((tick, index) => <span key={index}>
            {loading ? <span className={styles.skeleton} /> :
              !error && (peak > 0n || index === 2) && compactNumber.format(Number(tick) / 100)}
          </span>)}
        </div>
        <div className={styles.plot}>
          {dailySlots.map(index => {
            const day = series[index];
            const height = ceiling && day ? Number(amounts[index] * 1000n / ceiling) / 10 : 0;
            return (
              <div key={day?.date ?? index} className={styles.column}>
                {day && (!sharedCurrency || hasSales) ? <button type="button" className={styles.point} aria-label={pointLabel(index)}
                  data-active={activeDay === index} onFocus={() => setActiveDay(index)}
                  onBlur={() => setActiveDay(null)}
                  onPointerEnter={event => { if (event.pointerType === 'mouse') setActiveDay(index); }}
                  onPointerLeave={event => {
                    if (event.pointerType === 'mouse' && document.activeElement !== event.currentTarget) setActiveDay(null);
                  }}
                  onClick={() => setActiveDay(index)}>
                  <span className={styles.bar} style={{ '--bar-height': `${height}%` }} />
                </button> : <div className={styles.point} aria-hidden="true">
                  {loading && <span className={`${styles.bar} ${styles.skeleton}`} />}
                </div>}
                {day ? <time className={styles.tick} dateTime={day.date} aria-hidden="true">{shortDate.format(dateAt(day))}</time>
                  : <span className={styles.tick} aria-hidden="true">{loading && <span className={styles.skeleton} />}</span>}
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}

export function ProductRanking({ ranking, loading, error, scope = 'Unidades en los últimos 7 días' }) {
  const peak = BigInt(ranking[0]?.quantity ?? 1);
  return (
    <section className={styles.panel} aria-labelledby="top-products">
      <div className={styles.panelHeading}>
        <div>
          <h3 id="top-products">Platos y bebidas más vendidos</h3>
          <p>{scope}</p>
        </div>
      </div>
      {!loading && !ranking.length && <p className={styles.rankingStatus} role={error ? undefined : 'status'}>
        {error ? 'Ranking no disponible.' : 'Sin platos vendidos en este período.'}
      </p>}
      <ol className={styles.ranking} aria-hidden={loading || !ranking.length || undefined}>
        {rankingSlots.map(index => {
          const product = ranking[index];
          const width = product ? Number(BigInt(product.quantity) * 1000n / peak) / 10 : 0;
          return (
            <li key={product?.productId ?? index} aria-hidden={!product || undefined}>
              {product ? <>
                <span className={styles.rank}>{index + 1}</span>
                <span className={styles.product}>{product.name}
                  <span className={styles.track} aria-hidden="true"><span style={{ width: `${width}%` }} /></span>
                </span>
                <strong>{quantityFormat.format(BigInt(product.quantity))}</strong>
              </> : loading && <>
                <span className={styles.skeleton} /><span className={styles.skeleton} /><span className={styles.skeleton} />
              </>}
            </li>
          );
        })}
      </ol>
    </section>
  );
}

export default function SalesTrends({ sales, loading, error }) {
  return (
    <div className={styles.trends}>
      <SalesChart sales={sales} loading={loading} error={error} />
      <ProductRanking ranking={sales?.topProducts ?? []} loading={loading} error={error} />
    </div>
  );
}
