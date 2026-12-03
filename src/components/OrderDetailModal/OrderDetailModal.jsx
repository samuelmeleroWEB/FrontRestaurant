import { useEffect, useRef, useState } from 'react';
import styles from './OrderDetailModal.module.css';
import { Pencil, ReceiptText, X } from 'lucide-react';
import { useAuth } from '../../context/useAuth';
import { formatMinorAmount, formatOrderTotal } from '../../utils/orderMoney';
import OrderComposer from '../../pages/TablesPage/OrderComposer';
import OrderAccount from './OrderAccount';
import axios from '../../api/axios';
import { can } from '../../access';

const OrderDetailModal = ({ order, assignedWaiter, loading, error, showAmounts, mayEdit, onClose, onEdited, onCancelled, onRefresh }) => {
  const { user } = useAuth();
  const orderTitle = order.table?.number ? `Mesa ${order.table.number}` : 'Para llevar';
  const waiter = order.user?.email ?? (String(order.user?._id ?? order.user) === String(user?.id) ? user?.email : null);
  const displayId = order.orderNumber || order._id.slice(-4).toUpperCase();
  const dialog = useRef(null);
  const closeButton = useRef(null);
  const cancelButton = useRef(null);
  const accountButton = useRef(null);
  const reasonField = useRef(null);
  const restoreCancelFocus = useRef(false);
  const [unknownVolume] = useState(() => !Array.isArray(order.items));
  const awaitingItems = loading && !Array.isArray(order.items);
  const [draftOrder, setDraftOrder] = useState(null);
  const [accountOpen, setAccountOpen] = useState(false);
  const [savedRevision, setSavedRevision] = useState(null);
  const [confirming, setConfirming] = useState(false);
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [cancelError, setCancelError] = useState(null);
  const [service, setService] = useState(null);
  const [serviceError, setServiceError] = useState('');
  const serviceLock = useRef(false);
  const canEdit = !confirming && !error && mayEdit && order.canEdit;
  const canServe = can(user, 'orders:serve') && !order.paymentRegistered &&
    ['pendiente', 'cocinando', 'listo'].includes(order.status);
  const hasReady = canServe && order.items?.some(item => item.preparationStatus === 'listo' && !item.servedAt);
  const nextAction = hasReady ? 'Confirma el servicio de los productos listos.'
    : canServe ? 'Cocina actualizará la comanda cuando termine la preparación.'
      : order.status === 'servido' && showAmounts ? 'Abre la cuenta interna para registrar el cobro.' : null;
  const statusLabels = { pendiente: 'Pendiente', cocinando: 'En preparación', listo: 'Listo',
    servido: 'Servido', cerrado: 'Cerrado', cancelado: 'Cancelado' };
  const history = [
    ...(order.statusHistory ?? []).map(event => ({ ...event, description: `${event.from} → ${event.to}` })),
    ...(order.editHistory ?? []).map(event => ({
      ...event,
      description: event.itemsBefore
        ? (event.notesBefore !== event.notesAfter ? 'Líneas y observaciones editadas' : 'Líneas editadas')
        : 'Observaciones editadas',
    })),
  ].sort((a, b) => Date.parse(a.at) - Date.parse(b.at));

  useEffect(() => {
    const element = dialog.current;
    element.showModal();
    return () => element.close();
  }, []);

  useEffect(() => {
    if (confirming) reasonField.current?.focus();
    else if (restoreCancelFocus.current) {
      restoreCancelFocus.current = false;
      cancelButton.current?.focus();
    }
  }, [confirming]);

  const cancelOrder = async (event) => {
    event.preventDefault();
    if (submitting || cancelError?.conflict || !order.canCancel) return;
    if (!reason.trim()) {
      reasonField.current.setCustomValidity('Escribe el motivo de la cancelación.');
      reasonField.current.reportValidity();
      return;
    }
    setSubmitting(true);
    setCancelError(null);
    try {
      const { data } = await axios.patch(`/orders/${order._id}/cancel`, {
        reason: reason.trim(),
        expectedStatus: order.status,
      });
      closeButton.current.focus();
      setConfirming(false);
      setReason('');
      onCancelled(data);
    } catch (failure) {
      setCancelError({
        message: failure.response?.data?.message || 'No se pudo cancelar el pedido.',
        conflict: failure.response?.status === 409,
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleBackdropClick = (event) => {
    if (submitting || serviceLock.current || event.currentTarget !== event.target) return;
    const { left, right, top, bottom } = event.currentTarget.getBoundingClientRect();
    if (event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom) {
      dialog.current.close();
    }
  };

  async function serve(item, button) {
    if (serviceLock.current) return;
    serviceLock.current = true;
    setService(item._id);
    setServiceError('');
    try {
      await axios.patch(`/orders/${order._id}/items/${item._id}/serve`, {});
      if (document.activeElement === button) closeButton.current?.focus();
      onRefresh();
    } catch (failure) {
      setServiceError(failure.response?.data?.message || 'No se pudo confirmar el servicio.');
      if (failure.response?.status === 409) onRefresh();
    } finally {
      serviceLock.current = false;
      setService(null);
    }
  }

  return (
    <dialog
      ref={dialog}
      className={styles.modal}
      data-unknown-volume={unknownVolume || undefined}
      aria-labelledby="order-detail-title"
      onCancel={(event) => { if (submitting || serviceLock.current || accountOpen) event.preventDefault(); }}
      onClose={() => { if (!dialog.current?.open) onClose(); }}
      onClick={handleBackdropClick}
    >
        <header className={styles.header}>
          <div className={styles.titleArea}>
            <h2 id="order-detail-title">{orderTitle}</h2>
            <span className={styles.orderId}>Comanda #{displayId}</span>
          </div>
          <button ref={closeButton} type="button" aria-label="Cerrar detalle"
            aria-disabled={submitting || Boolean(service)}
            onClick={() => { if (!submitting && !serviceLock.current) dialog.current.close(); }} className={styles.closeBtn}>
            <X size={20} />
          </button>
        </header>

        {loading && <span className={styles.loadingStatus} role="status">Cargando detalle de la comanda</span>}
        {error && <div className={`empty-state ${styles.error}`}><p role="alert">{error}</p>
          <button type="button" onClick={() => { closeButton.current.focus(); onRefresh(true); }}>Reintentar</button></div>}
        {!error && <div className={styles.content} aria-busy={loading}>
          <section className={styles.ticket} aria-labelledby="order-lines-title">
          <div className={styles.infoRow}>
            {waiter ? <span>Camarero {waiter}</span> : assignedWaiter && <span>Camarero asignado {assignedWaiter}</span>}
            {!waiter && !assignedWaiter && order.createdAt && (
              <time dateTime={order.createdAt}>{new Date(order.createdAt).toLocaleString('es', {
                dateStyle: 'short', timeStyle: 'short', timeZone: order.timeZone ?? 'Europe/Madrid',
              })}</time>
            )}
            {awaitingItems && !waiter && !assignedWaiter && !order.createdAt &&
              <span className={styles.placeholder} aria-hidden="true" />}
            <span className={`${styles.statusLabel} ${styles[order.status?.toLowerCase()]}`}>
              {order.status ? statusLabels[order.status] ?? order.status
                : awaitingItems ? <span className={styles.placeholder} aria-hidden="true" /> : 'Pendiente'}
            </span>
          </div>

          <div className={styles.itemsList}>
            <h3 id="order-lines-title">Productos de la comanda</h3>
            {(nextAction || awaitingItems) && <p className={styles.sentLabel}
              data-placeholder={awaitingItems || undefined} aria-hidden={awaitingItems || undefined}>
              {nextAction || 'Cocina actualizará la comanda cuando termine la preparación.'}
            </p>}
            {serviceError && <p role="alert">{serviceError}</p>}
            {!awaitingItems && !order.items?.length && <p className="empty-state">La comanda no contiene productos.</p>}
            <ul className={styles.lines}>
              {awaitingItems && <li className={styles.item} aria-hidden="true">
                <span className={styles.placeholder} /><span className={styles.productName}>
                  <span className={styles.placeholder} /><span className={styles.placeholder} />
                </span>
                {showAmounts && <span className={styles.placeholder} />}
              </li>}
              {order.items?.map((item, index) => {
                const name = item.productName || item.product?.name || 'Producto desconocido';
                const state = item.servedAt || order.status === 'servido' ? 'servido' : item.preparationStatus;
                return (
              <li key={item._id ?? index} className={styles.item}>
                <span className={styles.quantity}>{item.quantity} ×</span>
                <div className={styles.productName}>
                  <span>{name}</span>
                  {state && <small>{item.requiresKitchen === false ? 'Sala' : 'Cocina'} · {statusLabels[state]}</small>}
                  {item.notes && <small className={styles.lineNote}>Observación · {item.notes}</small>}
                  {canServe && state === 'listo' && <button type="button" className={styles.editBtn}
                    aria-label={`Confirmar servicio de ${name}`} aria-disabled={Boolean(service) || loading}
                    onClick={event => { if (!loading) void serve(item, event.currentTarget); }}>
                    {service === item._id ? 'Confirmando…' : 'Confirmar servicio'}
                  </button>}
                </div>
                {showAmounts && (
                  <span className={styles.itemPrice}>
                    {order.pricingSource === 'snapshot'
                      ? formatMinorAmount(item.lineTotalMinor, order.currency)
                      : 'Importe desconocido'}
                  </span>
                )}
              </li>
                );
              })}
            </ul>
          </div>
          {showAmounts && (
            <footer className={styles.footer}>
              <div className={styles.total}>
                <span>Importe del pedido</span>
                <span className={styles.totalAmount}>
                  {loading && !order.pricingSource ? <span className={styles.placeholder} /> : formatOrderTotal(order)}
                </span>
              </div>
              <button ref={accountButton} type="button" className={styles.editBtn} disabled={loading}
                onClick={() => setAccountOpen(true)}><ReceiptText size={17} aria-hidden="true" /> Ver cuenta interna</button>
            </footer>
          )}
          </section>
          <aside className={styles.metadata}>
          <div className={styles.notes}>
            <h3>Observaciones</h3>
            {awaitingItems && !order.notes ? <span className={styles.placeholder} aria-hidden="true" />
              : <p>{order.notes || 'Sin observaciones'}</p>}
          </div>
          <div className={styles.notes}>
            <h3 id="order-history-title">Historial</h3>
            <div className={styles.historyBody} role="region" aria-labelledby="order-history-title"
              tabIndex={history.length ? 0 : undefined}>
              {history.length ? (
                <ol className={styles.history}>
                  {history.map((event, index) => (
                    <li key={index}>
                      <time dateTime={event.at}>{new Date(event.at).toLocaleString([], { timeZone: order.timeZone ?? 'Europe/Madrid' })}</time>
                      {' · '}{event.description}
                      {event.reason && <p>Motivo: {event.reason}</p>}
                    </li>
                  ))}
                </ol>
              ) : loading ? <span className={styles.placeholder} aria-hidden="true" /> : <p>Sin cambios registrados.</p>}
            </div>
          </div>
          </aside>
        </div>}
        <div className={styles.orderActions}>
          {canEdit && (
            <button type="button" className={styles.primary} disabled={loading} onClick={() => setDraftOrder(order)}>
              <Pencil size={17} aria-hidden="true" /> Editar comanda
            </button>
          )}
          {order.canCancel && !error && !confirming && (
            <button ref={cancelButton} type="button" className={styles.cancelBtn} disabled={loading}
              onClick={() => setConfirming(true)}>
              Cancelar pedido
            </button>
          )}
        </div>
        {confirming && (
          <form className={styles.cancelForm} onSubmit={cancelOrder} aria-busy={submitting}>
            <label htmlFor="cancellation-reason">Motivo de cancelación</label>
            <textarea id="cancellation-reason" ref={reasonField} value={reason} required maxLength={500}
              rows={3} readOnly={submitting} onChange={(event) => {
                event.target.setCustomValidity('');
                setReason(event.target.value);
              }} />
            {cancelError && <p role="alert">{cancelError.message}</p>}
            <div className={styles.cancelActions}>
              {cancelError?.conflict ? (
                <button type="button" className={styles.editBtn} onClick={() => {
                  closeButton.current.focus();
                  setConfirming(false);
                  setCancelError(null);
                  onRefresh(true);
                }}>Actualizar pedido</button>
              ) : (
                <button type="submit" className={styles.cancelBtn} aria-disabled={submitting}>
                  {submitting ? 'Cancelando…' : 'Confirmar cancelación'}
                </button>
              )}
              <button type="button" className={styles.editBtn} aria-disabled={submitting}
                onClick={() => {
                  if (submitting) return;
                  restoreCancelFocus.current = true;
                  setConfirming(false);
                  setCancelError(null);
                  setReason('');
                }}>Volver</button>
            </div>
          </form>
        )}
        {order.status === 'cancelado' && !loading && !error && <p role="status">Pedido cancelado.</p>}
        {savedRevision !== null && savedRevision === order.editRevision &&
          <p role="status">Cambios guardados.</p>}
        {showAmounts && accountOpen && (
          <OrderAccount orderId={order._id} onSale={() => onRefresh(true)} onClose={() => {
            setAccountOpen(false);
            requestAnimationFrame(() => { if (dialog.current?.open) accountButton.current?.focus(); });
          }} />
        )}
        {draftOrder && (
          <OrderComposer order={draftOrder} visible onClose={(changed) => {
            setDraftOrder(null);
            if (changed) {
              closeButton.current.focus();
              void onRefresh();
            }
          }} onEdited={(updated) => {
            onEdited(updated);
            setSavedRevision(updated.editRevision);
          }} />
        )}
    </dialog>
  );
};

export default OrderDetailModal;
