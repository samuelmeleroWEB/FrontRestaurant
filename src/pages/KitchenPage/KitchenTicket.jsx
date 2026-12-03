import { AlertCircle, Check, ChevronRight, Clock3, Timer } from 'lucide-react';
import styles from './KitchenDisplay.module.css';

const preparation = {
  pendiente: { label: 'Pendiente', action: 'Iniciar', next: 'cocinando' },
  cocinando: { label: 'En preparación', action: 'Marcar listo', next: 'listo' },
  listo: { label: 'Listo' },
};

function elapsed(timestamp, now) {
  const seconds = Math.max(0, Math.floor((now - timestamp) / 1000));
  const hours = Math.floor(seconds / 3600);
  return [hours, Math.floor(seconds / 60) % 60, seconds % 60].map(unit => String(unit).padStart(2, '0')).join(':');
}

function SkeletonLine({ ready }) {
  return (
    <li className={styles.item}>
      <span className={styles.quantity} data-placeholder />
      <div className={styles.itemInfo}><span data-placeholder /><span data-placeholder /></div>
      {ready ? <span className={styles.lineDone} data-placeholder /> :
        <span className={styles.lineAction} data-placeholder />}
    </li>
  );
}

export default function KitchenTicket({ order, skeleton, status, now, longest, timeZone, products, showWaiter, waiter,
  onPrepare, preparingLine }) {
  const ready = status === 'listo';
  const timestamp = Date.parse(order?.createdAt);
  const hasTime = Number.isFinite(timestamp);
  const table = order?.table?.number != null ? `Mesa ${order.table.number}` : 'Mesa no disponible';
  const reference = order?.orderNumber || order?._id.slice(-4);
  const items = order?.items ?? [];
  const total = items.reduce((sum, item) => sum + item.quantity, 0);
  const completed = ready ? total : items.reduce((sum, item) =>
    sum + (item.preparationStatus === 'listo' ? item.quantity : 0), 0);

  return (
    <article className={styles.ticket} data-ticket={order?._id} data-longest={longest || undefined}
      tabIndex={skeleton ? undefined : -1} aria-labelledby={order && `ticket-${order._id}`}
      aria-hidden={skeleton || undefined} inert={skeleton}>
      <header className={styles.ticketHeader}>
        <div className={styles.identity}>
          <h3 id={order && `ticket-${order._id}`} data-placeholder={skeleton || undefined}>{!skeleton && table}</h3>
          <span className={styles.reference} title={order?._id} data-placeholder={skeleton || undefined}>
            {reference && `#${reference}`}
          </span>
        </div>
        <div className={styles.timing}>
          <span className={styles.entry} data-placeholder={skeleton || undefined}>
            {hasTime && <><Clock3 size={14} aria-hidden="true" /><span className={styles.entryLabel}>Entrada</span>
              <time dateTime={order.createdAt}>
                {new Intl.DateTimeFormat('es-ES', { hour: '2-digit', minute: '2-digit',
                  timeZone: order.timeZone ?? timeZone }).format(timestamp)}
              </time>
            </>}
            {!skeleton && !hasTime && 'Entrada no disponible'}
          </span>
          <span className={styles.timer} data-placeholder={skeleton || undefined}
            role={hasTime ? 'timer' : undefined} aria-label={hasTime ? 'Tiempo desde la entrada' : undefined}>
            {hasTime && <><Timer size={15} aria-hidden="true" />{elapsed(timestamp, now)}</>}
            {!skeleton && !hasTime && '—'}
          </span>
        </div>
        {showWaiter && <p className={styles.waiter} data-placeholder={skeleton || undefined}>
          {waiter && `Camarero · ${waiter}`}
        </p>}
      </header>

      {order?.notes && <p className={styles.notes}>
        <AlertCircle size={17} aria-hidden="true" />
        <span><strong>Observaciones de cocina</strong>{order.notes}</span>
      </p>}

      <ul className={styles.items} aria-label="Platos">
        {skeleton && <><SkeletonLine ready={ready} /><SkeletonLine ready={ready} /></>}
        {items.map((item, index) => {
          const name = item.productName || item.product?.name || 'Plato';
          const state = preparation[item.preparationStatus] ?? (ready ? preparation.listo : {});
          const recipe = products?.get(item.product?._id ?? item.product);
          const allergens = item.allergens ?? item.product?.allergens ?? recipe?.allergens;
          return (
            <li key={ready ? index : item._id} className={styles.item}>
              <span className={styles.quantity}>{item.quantity}×</span>
              <div className={styles.itemInfo}>
                <strong>{name}</strong>
                <span>{state.label}</span>
                {item.notes && <span className={styles.lineNote}>Observación · {item.notes}</span>}
                {allergens?.length > 0 && <span className={styles.lineNote}>Alérgenos en carta · {allergens.join(', ')}</span>}
              </div>
              {state.next && !ready && <button type="button" className={styles.lineAction} data-next={state.next}
                data-line={item._id} data-order={order._id} aria-disabled={Boolean(preparingLine)}
                aria-busy={preparingLine === item._id || undefined}
                aria-label={`${state.action} ${name}, ${table}, pedido ${reference}`}
                onClick={() => onPrepare(order._id, item._id, state.next)}>
                {state.action}<ChevronRight size={15} aria-hidden="true" />
              </button>}
              {state === preparation.listo && <span className={styles.lineDone}><Check size={18} aria-hidden="true" /></span>}
            </li>
          );
        })}
      </ul>

      <footer className={styles.ticketFooter}>
        <div className={styles.progressLabel}>
          <span data-placeholder={skeleton || undefined}>{!skeleton && `${completed} de ${total} platos listos`}</span>
          {longest && <strong><Clock3 size={14} aria-hidden="true" /> Mayor espera</strong>}
        </div>
        {skeleton ? <span className={styles.progress} data-placeholder /> : total > 0 &&
          <progress className={styles.progress} max={total} value={completed} aria-label="Progreso de preparación" />}
      </footer>
    </article>
  );
}
