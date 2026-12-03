import { useState, useEffect, useRef } from 'react';
import { Armchair, ArrowUpRight, BellRing, ChefHat, ReceiptText, RefreshCw, SlidersHorizontal, UtensilsCrossed } from 'lucide-react';
import { Link } from 'react-router-dom';
import Sidebar from '../../components/Sidebar/Sidebar';
import OrderCard from '../../components/OrderCard/OrderCard';
import OrderDetailModal from '../../components/OrderDetailModal/OrderDetailModal';
import axios from '../../api/axios';
import styles from './HomePage.module.css';
import { useAuth } from '../../context/useAuth';
import { useReadyOrders } from '../../context/useReadyOrders';
import { can, views } from '../../access';
import RestaurantIndicators from './RestaurantIndicators';
import RestaurantHours from './RestaurantHours';
import KitchenPage from '../KitchenPage/KitchenPage';

const initialFilters = { status: 'active', from: '', through: '' };
const pageSize = 12;
const orderStates = {
  pendiente: 'Pendientes',
  cocinando: 'En preparación',
  listo: 'Listos para servir',
  servido: 'Servidos',
  cerrado: 'Cerrados',
  cancelado: 'Cancelados',
  unknown: 'Sin estado reconocido',
};
const activeStates = ['pendiente', 'cocinando', 'listo'];
const dashboardLinks = [
  { ...views.tables, Icon: Armchair },
  { ...views.kitchen, Icon: ChefHat },
  { ...views.sales, Icon: ReceiptText },
  { ...views.ready, Icon: BellRing },
  { ...views.menu, Icon: UtensilsCrossed },
];

const OrderDashboard = ({ user }) => {
  const [draft, setDraft] = useState(initialFilters);
  const [request, setRequest] = useState({ filters: initialFilters, cursors: [null] });
  const [result, setResult] = useState(null);
  const [selected, setSelected] = useState(null);
  const [detail, setDetail] = useState(null);
  const [indicatorRevision, setIndicatorRevision] = useState(0);
  const heading = useRef(null);
  const detailTrigger = useRef(null);
  const statusFilter = useRef(null);
  const ready = useReadyOrders();
  const showAmounts = can(user, 'orders:amounts');
  const showIndicators = can(user, 'sales:read');
  const shortcuts = dashboardLinks.filter(({ permission, path }) =>
    can(user, permission) && (!showIndicators || path !== views.menu.path));
  const loading = result?.request !== request;
  const { orders = [], error, nextCursor } = result ?? {};
  const { filters, cursors } = request;
  const states = filters.status === 'active'
    ? [...activeStates, ...(orders.some(order => !Object.hasOwn(orderStates, order.status)) ? ['unknown'] : [])] :
    filters.status ? [filters.status] : Object.keys(orderStates);
  const activeCount = orders.length;
  const summary = !loading && !error && filters.status === 'active' && !filters.from && !filters.through
    ? `${activeCount} ${activeCount === 1 ? 'comanda activa' : 'comandas activas'} en esta página` : null;

  useEffect(() => {
    const controller = new AbortController();
    const params = {
      limit: pageSize,
      status: filters.status || undefined,
      fromDay: filters.from || undefined,
      throughDay: filters.through || undefined,
      cursor: cursors.at(-1) ?? undefined,
    };
    axios.get('/orders', { params, signal: controller.signal }).then(({ data }) => {
      if (!controller.signal.aborted) setResult({ request, ...data });
    }).catch((failure) => {
      if (!controller.signal.aborted) setResult({
        request,
        error: failure.response?.data?.message || 'No se pudieron cargar los pedidos',
      });
    });
    return () => controller.abort();
  }, [request, filters, cursors]);

  useEffect(() => {
    if (!selected) return;
    const controller = new AbortController();
    axios.get('/orders/' + selected._id, { signal: controller.signal }).then(({ data }) => {
      if (!controller.signal.aborted) setDetail({ order: data });
    }).catch((failure) => {
      if (!controller.signal.aborted) setDetail({
        error: failure.response?.data?.message || 'No se pudo cargar el detalle del pedido',
      });
    });
    return () => controller.abort();
  }, [selected]);

  const refresh = () => {
    setRequest(current => ({ ...current }));
    setIndicatorRevision(current => current + 1);
  };

  const changePage = (newCursors) => {
    heading.current.focus();
    setRequest({ filters, cursors: newCursors });
  };

  const handleStatusUpdate = (order, restoreFocus) => {
    if (order.status === 'servido') ready?.removeServedOrder(order._id);
    if (restoreFocus) heading.current.focus();
    refresh();
  };

  return (
    <div className={styles.container}>
      <Sidebar />
      <main className={`${styles.mainContent} ${styles.dashboard}`}>
        <RestaurantHours revision={indicatorRevision} heading={heading} summary={summary}
          title={showIndicators ? 'Inicio' : 'Servicio de sala'}>
          <button type="button" onClick={refresh} className={styles.refreshBtn}
            aria-label={showIndicators ? 'Actualizar pedidos e indicadores' : 'Actualizar pedidos'}>
            <RefreshCw size={17} className={loading ? styles.spin : ''} aria-hidden="true" />
            Actualizar
          </button>
        </RestaurantHours>

        <nav className={styles.shortcuts} aria-label="Accesos directos">
          {shortcuts.map(item => {
            const { path, label, Icon } = item;
            return <Link key={path} to={path}>
              <Icon size={17} aria-hidden="true" />{label}<ArrowUpRight size={14} aria-hidden="true" />
            </Link>;
          })}
        </nav>

        {showIndicators && <RestaurantIndicators revision={indicatorRevision} />}

        <section aria-labelledby="dashboard-orders" className={styles.orders}>
        <div className={styles.orderHeading}>
          <h2 id="dashboard-orders">Comandas</h2>
          <div className={styles.orderCount}>
            {loading ? <span className={styles.metaSkeleton} aria-hidden="true" />
              : !error && <span>{orders.length} {orders.length === 1 ? 'comanda' : 'comandas'}</span>}
          </div>
        </div>
        <form className={styles.filters} onSubmit={(event) => {
          event.preventDefault();
          setRequest({ filters: draft, cursors: [null] });
        }}>
          <label>Estado
            <select ref={statusFilter} value={draft.status} onChange={(event) => setDraft({ ...draft, status: event.target.value })}>
              <option value="active">Activos</option>
              {showAmounts && <option value="">Todos</option>}
              <option value="pendiente">Pendientes</option>
              <option value="cocinando">Cocinando</option>
              <option value="listo">Listos</option>
              {showAmounts && <option value="servido">Servidos</option>}
              {showAmounts && <option value="cerrado">Cerrados</option>}
              {showAmounts && <option value="cancelado">Cancelados</option>}
            </select>
          </label>
          <label>Desde
            <input type="date" value={draft.from} max={draft.through || undefined}
              onChange={(event) => setDraft({ ...draft, from: event.target.value })} />
          </label>
          <label>Hasta
            <input type="date" value={draft.through} min={draft.from || undefined}
              onChange={(event) => setDraft({ ...draft, through: event.target.value })} />
          </label>
          <button type="submit"><SlidersHorizontal size={17} aria-hidden="true" /> Aplicar filtros</button>
          {(draft.status !== initialFilters.status || draft.from || draft.through ||
            filters.status !== initialFilters.status || filters.from || filters.through) && (
            <button type="button" onClick={() => {
              statusFilter.current.focus();
              setDraft(initialFilters);
              setRequest({ filters: initialFilters, cursors: [null] });
            }}>Restablecer</button>
          )}
        </form>

        {loading && <p className={styles.hiddenStatus} role="status">Cargando pedidos…</p>}
        {!loading && error && <div className="empty-state"><p role="alert">{error}</p>
          <button type="button" onClick={() => { heading.current.focus(); refresh(); }}>Reintentar</button></div>}
        {!loading && !error && !orders.length && <p className="empty-state" role="status">No hay pedidos para estos filtros.</p>}
        <nav className={styles.pagination} aria-label="Paginación de pedidos">
          <button type="button" disabled={loading || cursors.length === 1}
            onClick={() => changePage(cursors.slice(0, -1))}>Anterior</button>
          <span aria-live="polite">Página {cursors.length}</span>
          <button type="button" disabled={loading || !nextCursor}
            onClick={() => changePage([...cursors, nextCursor])}>Siguiente</button>
        </nav>
        <div className={styles.lanes} aria-busy={loading}>
          {(loading || (!error && orders.length > 0)) && states.map(status => {
            const lane = orders.filter(order =>
              (Object.hasOwn(orderStates, order.status) ? order.status : 'unknown') === status);
            if (!loading && !lane.length && filters.status !== 'active') return null;
            const displayed = loading && !lane.length ? [undefined] : lane;
            const nextStatus = user.orderTransitions?.find(({ from }) => from === status)?.to;
            return (
              <section key={status} className={styles.lane} data-status={status}
                aria-labelledby={`lane-${status}`}>
                <h3 id={`lane-${status}`}>{orderStates[status]}
                  {loading && !result ? <span className={styles.metaSkeleton} aria-hidden="true" /> : <span>{lane.length}</span>}
                </h3>
                {!displayed.length && <p className={styles.laneEmpty}>Sin comandas en esta página.</p>}
                {displayed.map((order, index) => (
                  <OrderCard key={order?._id ?? index} order={order} skeleton={loading} compact
                    workspace placeholderStatus={status} showAmounts={showAmounts} nextStatus={nextStatus}
                    onOpen={(event) => {
                      detailTrigger.current = event.currentTarget;
                      setDetail(null);
                      setSelected(order);
                    }}
                    onOrderUpdate={handleStatusUpdate} />
                ))}
              </section>
            );
          })}
        </div>
        </section>
      </main>

      {selected && (
        <OrderDetailModal
          order={detail?.order ?? selected}
          loading={!detail}
          error={detail?.error}
          showAmounts={showAmounts}
          mayEdit={can(user, 'orders:edit')}
          onEdited={(order) => setDetail(current => ({ order: {
            ...order, statusHistory: current.order.statusHistory, editHistory: current.order.editHistory,
          } }))}
          onCancelled={(order) => {
            setDetail({ order });
            refresh();
          }}
          onRefresh={(reloadDetail = false) => {
            if (reloadDetail) setDetail(null);
            setSelected(current => ({ ...current }));
            refresh();
          }}
          onClose={() => {
            setSelected(null);
            const trigger = detailTrigger.current;
            if (trigger?.isConnected && !trigger.closest('[inert]')) trigger.focus();
            else heading.current.focus();
            detailTrigger.current = null;
          }}
        />
      )}
    </div>
  );
};

export default function HomePage() {
  const { user } = useAuth();
  return user.role === 'cocina' ? <KitchenPage dashboard /> : <OrderDashboard user={user} />;
}
