import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { BellRing, Check, ChefHat, Clock3, Maximize, Minimize, RefreshCw } from 'lucide-react';
import axios from '../../api/axios';
import { can, views } from '../../access';
import Sidebar from '../../components/Sidebar/Sidebar';
import { useAuth } from '../../context/useAuth';
import { pollInterval, usePolling } from '../../utils/usePolling';
import layout from '../HomePage/HomePage.module.css';
import KitchenTicket from './KitchenTicket';
import useKitchenPreparation from './useKitchenPreparation';
import styles from './KitchenDisplay.module.css';

const lanes = [
  { status: 'pendiente', title: 'Pendientes', Icon: Clock3 },
  { status: 'cocinando', title: 'En preparación', Icon: ChefHat },
  { status: 'listo', title: 'Listas', Icon: Check },
];

const timeOf = order => {
  const time = Date.parse(order.createdAt);
  return Number.isFinite(time) ? time : Infinity;
};
const oldestFirst = (a, b) => (timeOf(a) - timeOf(b)) || a._id.localeCompare(b._id);
const noOrders = [];

async function fetchReadyOrders(path, options) {
  const orders = [];
  let cursor;
  do {
    const { data } = await axios.get(path, { ...options, params: { status: 'listo', limit: 50, cursor } });
    orders.push(...data.orders.map(order => ({
      ...order, items: order.items.filter(item => item.requiresKitchen !== false),
    })).filter(order => order.items.length));
    cursor = data.nextCursor;
  } while (cursor);
  return { data: { orders } };
}

export default function KitchenDisplay() {
  const { user } = useAuth();
  const mayReadCatalog = can(user, views.menu.permission);
  const mayReadTables = can(user, views.tables.permission);
  const [tableFilter, setTableFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [notice, setNotice] = useState('');
  const [fullscreen, setFullscreen] = useState(false);
  const [fullscreenError, setFullscreenError] = useState('');
  const [now, setNow] = useState(Date.now);
  const [products, setProducts] = useState(null);
  const [waiters, setWaiters] = useState(null);
  const knownOrders = useRef(null);
  const display = useRef(null);
  const refreshButton = useRef(null);
  const focusedLine = useRef(null);
  const movedByAction = useRef(null);

  const active = usePolling('/orders/kitchen', 'No se pudo cargar la cola de cocina', {
    onData({ orders }) {
      if (knownOrders.current) {
        const added = orders.filter(order => !knownOrders.current.has(order._id));
        if (added.length) {
          setNotice(added.length === 1 ? `Nueva comanda #${added[0]._id.slice(-4)}` :
            `${added.length} comandas nuevas`);
        }
      } else {
        knownOrders.current = new Set();
      }
      orders.forEach(order => knownOrders.current.add(order._id));
      setNow(Date.now());
    },
  });
  const ready = usePolling('/orders', 'No se pudieron cargar las comandas listas', { fetchData: fetchReadyOrders });
  const settings = usePolling('/restaurant-settings/operation', 'Horario no disponible', { periodic: false });
  const readyOrders = ready.data?.orders ?? noOrders;
  const readyIds = new Set(readyOrders.map(order => order._id));
  const pendingOrders = (active.data?.orders ?? noOrders).filter(order => !readyIds.has(order._id));
  const orders = [...pendingOrders, ...readyOrders].sort(oldestFirst);
  const tableIds = [...new Set(orders.map(order => order.table?._id).filter(Boolean))].sort().join(',');

  const { prepareLine, preparingLine, preparationFeedback } = useKitchenPreparation(active.refresh, updated => {
    movedByAction.current = updated._id;
    if (updated.status === 'listo') {
      ready.update(current => current && {
        orders: [...current.orders.filter(order => order._id !== updated._id), updated],
      });
    }
    active.update(current => current && {
      orders: current.orders.flatMap(order => order._id !== updated._id ? [order] :
        updated.status === 'listo' ? [] : [updated]),
    });
  });

  useEffect(() => {
    const timer = window.setInterval(() => {
      if (!document.hidden) setNow(Date.now());
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!mayReadCatalog) return;
    const controller = new AbortController();
    axios.get('/products', { signal: controller.signal, timeout: pollInterval }).then(({ data }) => {
      if (!controller.signal.aborted) setProducts(new Map(data.map(product => [product._id, product])));
    }).catch(() => { /* Catalog enrichment is optional for the kitchen feed. */ });
    return () => controller.abort();
  }, [mayReadCatalog]);

  useEffect(() => {
    if (!mayReadTables || !tableIds) return;
    const controller = new AbortController();
    const options = { signal: controller.signal, timeout: pollInterval };
    Promise.allSettled(tableIds.split(',').map(id => axios.get(`/tables/${id}`, options))).then(results => {
      if (controller.signal.aborted) return;
      const entries = results.flatMap(result => {
        const opening = result.value?.data.opening;
        return opening?.order && opening.waiter?.email ? [[opening.order, opening.waiter.email]] : [];
      });
      setWaiters(new Map(entries));
    });
    return () => controller.abort();
  }, [mayReadTables, tableIds, active.now]);

  useEffect(() => {
    const sync = () => setFullscreen(document.fullscreenElement === display.current);
    document.addEventListener('fullscreenchange', sync);
    return () => document.removeEventListener('fullscreenchange', sync);
  }, []);

  useLayoutEffect(() => {
    const previous = focusedLine.current;
    if (previous && !previous.isConnected) {
      if (document.activeElement === document.body) {
        const ticket = previous.dataset.order;
        const line = previous.dataset.line;
        const sameTicket = display.current?.querySelector(`section:not([hidden]) article[data-ticket="${CSS.escape(ticket)}"]`);
        const next = sameTicket?.querySelector(`button[data-line="${CSS.escape(line)}"]`) ??
          sameTicket?.querySelector('button') ?? sameTicket ?? refreshButton.current;
        next?.focus({ preventScroll: movedByAction.current !== ticket });
      }
      if (focusedLine.current === previous) focusedLine.current = null;
    }
    movedByAction.current = null;
  }, [active.data, ready.data]);

  async function toggleFullscreen() {
    setFullscreenError('');
    try {
      if (document.fullscreenElement === display.current) await document.exitFullscreen();
      else await display.current.requestFullscreen();
    } catch {
      setFullscreenError('No se pudo cambiar el modo de pantalla completa.');
    }
  }

  const tables = [...new Set(orders.map(order => order.table?.number).filter(number => number != null))]
    .sort((a, b) => a - b);
  const pending = orders.filter(order => order.status === 'pendiente' && Number.isFinite(timeOf(order)));
  const longestWait = pending.length > 1 ? timeOf(pending[0]) : null;
  const error = preparationFeedback?.error || active.error || ready.error || fullscreenError;
  const loading = active.loading || ready.loading;

  return (
    <div className={layout.container}>
      <Sidebar />
      <main ref={display} className={styles.display} aria-labelledby="kds-title">
        <header className={styles.header}>
          <div className={styles.heading}>
            <span className={styles.emblem}><ChefHat size={27} aria-hidden="true" /></span>
            <h1 id="kds-title">Cocina</h1>
          </div>
          <div className={styles.headerActions}>
            <button type="button" ref={refreshButton} onClick={() => {
              active.refresh();
              ready.refresh();
              settings.refresh();
            }}>
              <RefreshCw size={17} aria-hidden="true" /> Actualizar cola
            </button>
            <button type="button" className={styles.fullscreen} disabled={!document.fullscreenEnabled}
              onClick={toggleFullscreen}>
              {fullscreen ? <Minimize size={17} aria-hidden="true" /> : <Maximize size={17} aria-hidden="true" />}
              {fullscreen ? 'Salir de pantalla completa' : 'Pantalla completa'}
            </button>
          </div>
        </header>

        <div className={styles.toolbar}>
          <label className={styles.filter}>Mesa
            <select value={tableFilter} onChange={event => setTableFilter(event.target.value)}>
              <option value="">Todas las mesas</option>
              {tableFilter && !tables.some(number => String(number) === tableFilter) &&
                <option value={tableFilter}>Mesa {tableFilter}</option>}
              {tables.map(number => <option key={number} value={number}>Mesa {number}</option>)}
            </select>
          </label>
          <label className={styles.filter}>Estado
            <select value={statusFilter} onChange={event => setStatusFilter(event.target.value)}>
              <option value="">Todos los estados</option>
              {lanes.map(({ status, title }) => <option key={status} value={status}>{title}</option>)}
            </select>
          </label>
          <div className={styles.activity}>
            <p className={styles.activityLabel} data-notice={Boolean(notice)} role="status">
              <BellRing size={16} aria-hidden="true" />
              {notice || 'Actualización automática'}
            </p>
            {notice && <button type="button" className={styles.dismiss} onClick={event => {
              if (document.activeElement === event.currentTarget) refreshButton.current?.focus();
              setNotice('');
            }}>Descartar aviso</button>}
          </div>
        </div>
        {error && <p className={styles.error} role="alert">{error}</p>}
        <p className={layout.hiddenStatus} role="status">{preparationFeedback?.message}</p>
        {loading && <p className={layout.hiddenStatus} role="status">Cargando cola de cocina…</p>}

        <div className={styles.board} data-filtered={Boolean(statusFilter)} onFocus={event => {
          focusedLine.current = event.target.matches('button[data-line]') ? event.target : null;
        }}>
          {lanes.map(lane => {
            const { status, title, Icon } = lane;
            const feed = status === 'listo' ? ready : active;
            const inLane = orders.filter(order => order.status === status);
            const visible = inLane.filter(order => !tableFilter || String(order.table?.number) === tableFilter);
            return (
              <section key={status} className={styles.lane} data-status={status}
                hidden={Boolean(statusFilter && statusFilter !== status)}
                aria-labelledby={`kds-${status}`} aria-busy={feed.loading}>
                <header className={styles.laneHeader}>
                  <Icon size={20} aria-hidden="true" />
                  <h2 id={`kds-${status}`}>{title}</h2>
                  <span className={styles.count} aria-label={feed.data ? `${inLane.length} comandas` : undefined}>
                    {feed.data ? inLane.length : '–'}
                  </span>
                </header>
                <div className={styles.tickets}>
                  {feed.loading && <KitchenTicket skeleton status={status} showWaiter={mayReadTables} />}
                  {!feed.loading && !visible.length && (!feed.error || feed.data) &&
                    <p className={styles.empty}>{tableFilter ? 'No hay comandas para esta mesa.' : 'No hay comandas en este estado.'}</p>}
                  {!feed.loading && !feed.data && feed.error &&
                    <p className={styles.empty}>Columna sin actualizar.</p>}
                  {visible.map(order => (
                    <KitchenTicket key={order._id} order={order} status={status} now={now}
                      longest={status === 'pendiente' && timeOf(order) === longestWait}
                      timeZone={settings.data?.timeZone} products={products}
                      showWaiter={mayReadTables} waiter={waiters?.get(order._id)}
                      onPrepare={prepareLine} preparingLine={preparingLine} />
                  ))}
                </div>
              </section>
            );
          })}
        </div>
      </main>
    </div>
  );
}
