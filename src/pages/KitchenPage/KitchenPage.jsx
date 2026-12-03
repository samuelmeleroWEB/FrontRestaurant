import { useLayoutEffect, useRef, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import OrderCard from '../../components/OrderCard/OrderCard';
import Sidebar from '../../components/Sidebar/Sidebar';
import { usePolling } from '../../utils/usePolling';
import layout from '../HomePage/HomePage.module.css';
import RestaurantHours from '../HomePage/RestaurantHours';
import KitchenDisplay from './KitchenDisplay';
import styles from './KitchenPage.module.css';
import useKitchenPreparation from './useKitchenPreparation';

const lanes = [
  { status: 'pendiente', title: 'Pendientes', empty: 'No hay pedidos pendientes.' },
  { status: 'cocinando', title: 'En preparación', empty: 'No hay pedidos en preparación.' },
];

function getAge(createdAt, now) {
  const timestamp = Date.parse(createdAt);
  return Number.isFinite(timestamp) ? Math.max(0, Math.floor((now - timestamp) / 60_000)) : null;
}

function KitchenDashboard() {
  const { data, now, error, loading, refresh, update } = usePolling(
    '/orders/kitchen', 'No se pudo cargar la cola de cocina',
  );
  const [revision, setRevision] = useState(0);
  const refreshButton = useRef(null);
  const focusedAction = useRef(null);

  useLayoutEffect(() => {
    if (focusedAction.current && !focusedAction.current.isConnected) {
      if (document.activeElement === document.body) refreshButton.current?.focus();
      focusedAction.current = null;
    }
  }, [data]);

  const { prepareLine, preparingLine, preparationFeedback } = useKitchenPreparation(refresh, updated => {
    update(current => current && {
      orders: current.orders.map(order => order._id === updated._id ? updated : order)
        .filter(order => lanes.some(lane => lane.status === order.status)),
    });
  });

  const queueSize = data?.orders.length;
  const refreshAction = <button type="button" className={layout.refreshBtn}
    ref={refreshButton} onClick={() => {
      refresh();
      setRevision(current => current + 1);
    }}>
    <RefreshCw size={17} aria-hidden="true" />
    Actualizar cola
  </button>;
  return (
    <div className={layout.container}>
      <Sidebar />
      <main className={`${layout.mainContent} ${layout.dashboard}`}>
        <RestaurantHours title="Servicio de cocina" revision={revision}
          summary={queueSize == null ? null : `${queueSize} ${queueSize === 1 ? 'comanda' : 'comandas'} en cola`}>
          {refreshAction}
        </RestaurantHours>
        <p className={layout.hiddenStatus} role="status">{preparationFeedback?.message}</p>
        {preparationFeedback?.error && <p role="alert">{preparationFeedback.error}</p>}
        {loading && <p className={layout.hiddenStatus} role="status">Cargando cola de cocina…</p>}
        {error && <p role="alert">{error}</p>}
        {(loading || data) && (
          <div className={`${styles.queue} ${layout.kitchenQueue}`} aria-busy={loading}
            onFocus={(event) => { focusedAction.current = event.target; }}>
            {lanes.map(({ status, title, empty }) => {
              const orders = data?.orders.filter(order => order.status === status);
              return (
                <section key={status} aria-labelledby={status} className={styles.lane}>
                  <h2 id={status}>{title}</h2>
                  {loading && <OrderCard skeleton compact kitchenAge={0} order={{
                    _id: '0000', status, table: { number: 10 },
                    items: [{ _id: status, quantity: 2, productName: 'Plato de ejemplo', preparationStatus: status }],
                    notes: 'Nota de cocina',
                  }} />}
                  {!error && orders?.length === 0 && <p className="empty-state">{empty}</p>}
                  {orders?.map(order => (
                    <OrderCard key={order._id} order={order} compact
                      kitchenAge={getAge(order.createdAt, now)}
                      onPrepareLine={prepareLine} preparingLine={preparingLine} />
                  ))}
                </section>
              );
            })}
          </div>
        )}
      </main>
    </div>
  );
}

export default function KitchenPage({ dashboard = false }) {
  return dashboard ? <KitchenDashboard /> : <KitchenDisplay />;
}
