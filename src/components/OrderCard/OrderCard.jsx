import { useRef, useState } from "react";
import { ArrowUpRight } from "lucide-react";
import axios from "../../api/axios";
import { formatOrderTotal } from "../../utils/orderMoney";
import { pollInterval } from "../../utils/usePolling";
import styles from "./OrderCard.module.css";

const placeholder = {
  _id: '0000', table: { number: 1 }, status: 'pendiente',
  createdAt: '2000-01-01T12:00:00.000Z', currency: 'USD', totalMinor: 1000, pricingSource: 'snapshot',
};

const linePreparation = {
  pendiente: { label: 'Pendiente', action: 'Iniciar', next: 'cocinando' },
  cocinando: { label: 'En preparación', action: 'Marcar listo', next: 'listo' },
  listo: { label: 'Listo' },
};
const orderLabels = {
  pendiente: 'Pendiente', cocinando: 'En preparación', listo: 'Listo',
  servido: 'Servido', cancelado: 'Cancelado', cerrado: 'Cerrado',
};

const OrderCard = ({
  placeholderStatus, order = { ...placeholder, status: placeholderStatus ?? placeholder.status },
  onOrderUpdate, onOpen, nextStatus, showAmounts, skeleton, kitchenAge, compact,
  onPrepareLine, preparingLine, onStatusError, showDetails = true, workspace, serviceLink,
}) => {
  const [loading, setLoading] = useState(false);
  const [failedUpdate, setFailedUpdate] = useState(null);
  const detailButton = useRef(null);
  const updating = useRef(false);

  const handleStatusChange = async (event) => {
    if (!nextStatus || updating.current) return;
    updating.current = true;
    const action = event.currentTarget;
    setFailedUpdate(null);
    try {
      setLoading(true);
      const res = await axios.patch(`/orders/${order._id}/status`, {
        status: nextStatus,
      }, { timeout: pollInterval });
      const restoreFocus = document.activeElement === action;
      if (restoreFocus) detailButton.current?.focus();
      onOrderUpdate(res.data, restoreFocus);
    } catch (error) {
      const message = error.response?.data?.message || "Error al actualizar";
      if (onStatusError) onStatusError(message, error.response?.status);
      else setFailedUpdate({ order, message });
    } finally {
      setLoading(false);
      updating.current = false;
    }
  };

  const getStatusClass = (status) => {
    if (!status) return "";
    return styles[status.toLowerCase()] || "";
  };

  const formatTime = (dateString) => {
    if (!dateString) return "";
    return new Date(dateString).toLocaleString([], {
      dateStyle: "short",
      timeStyle: "short",
      timeZone: order.timeZone ?? 'Europe/Madrid',
    });
  };

  const kitchen = kitchenAge !== undefined;
  const TableHeading = compact ? 'h4' : kitchen ? 'h3' : 'h2';
  const tableName = order.table?.number
    ? `Mesa ${order.table.number}`
    : kitchen ? "Mesa no disponible" : "Para llevar";
  const readyCount = order.items?.filter(item => item.preparationStatus === 'listo' && !item.servedAt).length;
  const statusHint = readyCount > 0 ? 'Hay productos listos para servir.'
    : order.status === 'servido' ? 'Cuenta disponible para cobrar.'
      : ['pendiente', 'cocinando'].includes(order.status) ? 'Pendiente de cocina.' : null;

  return (
    <div className={`${styles.card} ${kitchen ? styles.kitchenCard : ""} ${loading ? styles.updating : ""} ${skeleton ? styles.skeleton : ""} ${compact ? styles.compact : ""}`}
      data-workspace={workspace || undefined} inert={skeleton} aria-hidden={skeleton || undefined}>
      <div className={styles.cardHeader}>
        <div className={styles.orderIdentity}>
          <TableHeading className={styles.tableName}>
            {kitchen || !showDetails ? <span className={styles.tableLabel}>{tableName}</span> : (
              <button type="button" ref={detailButton} className={styles.detailButton} onClick={onOpen}>
                {tableName}{workspace && <ArrowUpRight size={16} aria-hidden="true" />}
              </button>
            )}
          </TableHeading>
          <span className={styles.orderTag}>
            {workspace ? '#' : 'ID: '}{order.orderNumber || order._id.slice(-4)}
          </span>
        </div>

        <span className={`${styles.statusBadge} ${getStatusClass(order.status)}`}>
          {orderLabels[order.status] ?? order.status}
        </span>
      </div>

      <time className={styles.timeInfo} dateTime={order.createdAt} title={kitchen ? formatTime(order.createdAt) : undefined}>
        {kitchen ? (kitchenAge === null ? 'Antigüedad no disponible' : `Hace ${kitchenAge} min`) : formatTime(order.createdAt)}
      </time>

      {kitchen ? (
        <div className={styles.kitchenBody}>
          <ul className={styles.kitchenItems} aria-label="Platos">
            {order.items?.map((item) => {
              const name = item.productName || item.product?.name || 'Plato';
              const { label, action, next } = linePreparation[item.preparationStatus];

              return (
                <li key={item._id} className={styles.kitchenItem}>
                  <div>
                    <span>{item.quantity} × {name}</span>
                    <span className={styles.lineStatus}>{label}</span>
                    {item.notes && <span className={styles.lineStatus}><strong>Observación</strong> {item.notes}</span>}
                  </div>
                  {next && (
                    <button type="button" className={styles.lineAction}
                      disabled={skeleton} aria-disabled={Boolean(preparingLine)}
                      aria-busy={preparingLine === item._id || undefined}
                      aria-label={`${action} ${name}, ${tableName}, pedido ${order._id.slice(-4)}`}
                      onClick={() => onPrepareLine(order._id, item._id, next)}>
                      {action}
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
          {order.notes && <p className={styles.kitchenNotes}><span><strong>Notas</strong> {order.notes}</span></p>}
        </div>
      ) : (
        <>
          <div className={styles.cardFooter}>
            <span className={styles.itemsCount}>
              {order.items?.reduce((acc, i) => acc + i.quantity, 0) || 0} productos
            </span>
            {showAmounts && <span className={styles.price}>{formatOrderTotal(order)}</span>}
          </div>
          <div className={styles.actionSlot}>{nextStatus ? (
            <button type="button" className={styles.statusAction} onClick={handleStatusChange} aria-disabled={loading}>
              {loading ? "Actualizando…" : `Marcar como ${nextStatus}`}
            </button>
          ) : serviceLink ?? (workspace && statusHint && <small>{statusHint}</small>)}</div>
          {failedUpdate?.order === order && <p role="alert">{failedUpdate.message}</p>}
        </>
      )}
    </div>
  );
};

export default OrderCard;
