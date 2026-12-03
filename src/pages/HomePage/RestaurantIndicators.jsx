import { useEffect, useState } from 'react';
import { Armchair, ClipboardList, ReceiptText } from 'lucide-react';
import api from '../../api/axios';
import { formatMinorAmount } from '../../utils/orderMoney';
import SalesTrends from './SalesTrends';
import styles from './RestaurantIndicators.module.css';

const numberFormat = new Intl.NumberFormat('es-ES');

function Indicator({ label, value, description, loading, icon, children }) {
  return (
    <div className={styles.indicator}>
      <dt>{icon}{label}</dt>
      <dd className={styles.value}>
        {loading ? <span className={styles.skeleton} aria-hidden="true" /> : value ?? 'Sin datos'}
      </dd>
      <dd className={styles.description}>
        <span className={styles.descriptionText}>
          {loading ? <span className={styles.skeleton} aria-hidden="true" /> : description}
        </span>
        {children}
      </dd>
    </div>
  );
}

export default function RestaurantIndicators({ revision }) {
  const [result, setResult] = useState(null);

  useEffect(() => {
    const controller = new AbortController();
    api.get('/indicators', { signal: controller.signal, timeout: 10_000 }).then(({ data }) => {
      if (!controller.signal.aborted) setResult({ revision, data });
    }).catch(error => {
      if (!controller.signal.aborted) setResult({
        revision,
        error: error.response?.data?.message || 'No se pudieron cargar los indicadores',
      });
    });
    return () => controller.abort();
  }, [revision]);

  const current = result?.revision === revision ? result : null;
  const loading = !current;
  const { data, error } = current ?? {};
  const { sales, orders, occupancy } = data ?? {};
  const empty = data && !sales.count && !orders.count && !orders.cancelled && !occupancy.total;
  const amounts = sales?.totals
    ? sales.totals.map(({ amountMinor, currency }) => formatMinorAmount(amountMinor, currency))
    : sales && [formatMinorAmount(sales.amountMinor, sales.currency)];

  return (
    <section className={styles.section} aria-labelledby="restaurant-indicators">
      <div className={styles.sectionTitle}>
        <h2 id="restaurant-indicators">El servicio en cifras</h2>
        <span>Hoy</span>
      </div>
      {loading && <p className={styles.srOnly} role="status">Cargando indicadores…</p>}
      {error && <p role="alert">{error}</p>}
      {empty && <p className="empty-state" role="status">Sin actividad del día ni mesas registradas.</p>}
      <div aria-busy={loading}>
        <dl className={styles.grid}>
          <Indicator label="Ventas cerradas" loading={loading} icon={<ReceiptText size={17} aria-hidden="true" />}
            value={amounts && (amounts.length ? amounts.join(' · ').replaceAll('\u00a0', ' ') : 'Sin ventas')}
            description={sales && `${numberFormat.format(sales.count)} ${sales.count === 1 ? 'cierre registrado' : 'cierres registrados'}`} />
          <Indicator label="Pedidos de hoy" loading={loading} icon={<ClipboardList size={17} aria-hidden="true" />}
            value={orders && numberFormat.format(orders.count)}
            description={orders && `${numberFormat.format(orders.cancelled)} cancelados aparte`} />
          <Indicator label="Ocupación actual" loading={loading} icon={<Armchair size={17} aria-hidden="true" />}
            value={occupancy && `${numberFormat.format(occupancy.occupied)} / ${numberFormat.format(occupancy.total)}`}
            description={occupancy && (occupancy.total ? 'Mesas ocupadas' : 'Sin mesas registradas')}>
            {occupancy?.total > 0
              ? <meter className={styles.occupancy} min={0} max={occupancy.total} value={occupancy.occupied}
                aria-label="Mesas ocupadas" />
              : <span aria-hidden="true" className={`${styles.occupancy} ${loading ? styles.skeleton : ''}`} />}
          </Indicator>
        </dl>
        <SalesTrends sales={sales} loading={loading} error={Boolean(error)} />
      </div>
    </section>
  );
}
