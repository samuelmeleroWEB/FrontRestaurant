import { useRef, useState } from 'react';
import { can, views } from '../../access';
import { useAuth } from '../../context/useAuth';
import { ReadyOrdersContext } from '../../context/useReadyOrders';
import { usePolling } from '../../utils/usePolling';
import styles from './Sidebar.module.css';

function ReadyOrders({ children }) {
  const announced = useRef(new Set());
  const [notice, setNotice] = useState('');
  const feed = usePolling('/orders/ready', 'No se pudieron cargar los pedidos listos', {
    onData({ orders }) {
      const newOrders = orders.filter(({ _id, readyLineIds, status }) => {
        const keys = status === 'listo' ? [_id] : readyLineIds ?? [];
        const fresh = keys.some(key => !announced.current.has(key));
        keys.forEach(key => announced.current.add(key));
        return fresh;
      });
      if (!newOrders.length) return;
      const ids = newOrders.map(({ _id }) => _id.slice(-4)).join(', ');
      if (newOrders.every(order => order.status === 'listo')) {
        setNotice(newOrders.length === 1 ? `Pedido listo para servir (${ids}).` :
          `${newOrders.length} pedidos listos para servir (${ids}).`);
      } else {
        setNotice(`Hay productos listos para servir (${ids}).`);
      }
    },
  });
  const removeServedOrder = (orderId) => feed.update(current => current && ({
    orders: current.orders.filter(({ _id }) => _id !== orderId),
  }));

  return (
    <ReadyOrdersContext.Provider value={{ ...feed, removeServedOrder }}>
      <div role="status" className={styles.srOnly}>{notice}</div>
      {children}
    </ReadyOrdersContext.Provider>
  );
}

export default function ReadyOrdersProvider({ children }) {
  const { user, demoId } = useAuth();
  return can(user, views.ready.permission) ? <ReadyOrders key={demoId ?? user.id}>{children}</ReadyOrders> : children;
}
