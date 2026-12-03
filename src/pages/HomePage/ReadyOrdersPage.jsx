import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { Link } from 'react-router-dom';
import OrderCard from '../../components/OrderCard/OrderCard';
import Sidebar from '../../components/Sidebar/Sidebar';
import { useReadyOrders } from '../../context/useReadyOrders';
import styles from './HomePage.module.css';

const placeholder = {
  _id: '0000', table: { number: 10 }, status: 'listo',
  createdAt: '2000-01-01T12:00:00.000Z', items: [{ quantity: 2 }],
};

export default function ReadyOrdersPage() {
  const { data, error, loading, refresh, removeServedOrder } = useReadyOrders();
  const [feedback, setFeedback] = useState(null);
  const heading = useRef(null);
  const focusedCardAction = useRef(null);
  const orders = data?.orders ?? [];

  useEffect(() => { heading.current.focus(); }, []);
  useLayoutEffect(() => {
    if (focusedCardAction.current && !focusedCardAction.current.isConnected) {
      if (document.activeElement === document.body) heading.current.focus();
      focusedCardAction.current = null;
    }
  }, [data]);

  return (
    <div className={styles.container}>
      <Sidebar />
      <main className={styles.mainContent}>
        <header className={styles.header}>
          <h1 className={styles.title} ref={heading} tabIndex={-1}>Listos para servir</h1>
          <button type="button" className={styles.refreshBtn} onClick={refresh} aria-label="Actualizar pedidos listos">
            <RefreshCw size={20} aria-hidden="true" />
          </button>
        </header>
        <p className={styles.hiddenStatus} role="status">{feedback?.message}</p>
        {feedback?.error && <p role="alert">{feedback.error}</p>}
        {loading && <p className={styles.hiddenStatus} role="status">Cargando pedidos listos…</p>}
        {error && <p role="alert">{error}</p>}
        {!error && !loading && !orders.length && <p className="empty-state" role="status">No hay pedidos listos para servir.</p>}
        <div className={styles.grid} aria-busy={loading}
          onFocus={(event) => { focusedCardAction.current = event.target; }}>
          {loading && <OrderCard order={placeholder} nextStatus="servido" showDetails={false} skeleton />}
          {orders.map(order => (
            <OrderCard key={order._id} order={order} nextStatus={order.status === 'listo' ? 'servido' : undefined} showDetails={false}
              serviceLink={order.status !== 'listo' && order.table?._id && (
                <Link to={`/mesas/${order.table._id}`}>Ver productos listos · Mesa {order.table.number}</Link>
              )}
              onOrderUpdate={(_order, restoreFocus) => {
                if (restoreFocus) heading.current.focus();
                removeServedOrder(order._id);
                setFeedback({ message: `Pedido ${order._id.slice(-4)} servido.` });
              }}
              onStatusError={(message, status) => {
                setFeedback({ error: message });
                if (status === 404 || status === 409) refresh(true);
              }} />
          ))}
        </div>
      </main>
    </div>
  );
}
