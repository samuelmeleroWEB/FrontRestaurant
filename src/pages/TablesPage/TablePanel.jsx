import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeftRight, CircleCheck, CircleDot, LayoutGrid, List, RefreshCw, X } from 'lucide-react';
import axios from '../../api/axios';
import { can, views } from '../../access';
import Sidebar from '../../components/Sidebar/Sidebar';
import OrderAccount from '../../components/OrderDetailModal/OrderAccount';
import OrderDetailModal from '../../components/OrderDetailModal/OrderDetailModal';
import { useAuth } from '../../context/useAuth';
import { usePolling } from '../../utils/usePolling';
import OrderComposer from './OrderComposer';
import { TableShape, TableStatus, TableTile } from './TableVisual';
import { capacityLabel, zoneOf } from './tablePresentation';
import layout from './TablesPage.module.css';
import styles from './TablePanel.module.css';

function useTables(path, periodic = true) {
  return usePolling(path, 'No se pudieron cargar los datos de mesas', { periodic });
}

const previewTables = [4, 4, 4, 4].map((capacity, index) => ({ number: index + 1, capacity }));

export default function TablePanel() {
  const { id } = useParams();
  const { user } = useAuth();
  const { data: tables, loading, error, refresh } = useTables('/tables');
  const [view, setView] = useState('floor');
  const [zoneFilter, setZoneFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const heading = useRef(null);
  const selectedTile = useRef(null);
  const hadDetail = useRef(false);
  const zoneGroups = Map.groupBy(tables ?? [], zoneOf);
  const activeZone = zoneGroups.has(zoneFilter.slice(1)) ? zoneFilter : '';
  const filtered = (tables ?? []).filter((table) => (!activeZone || zoneOf(table) === activeZone.slice(1)) &&
    (!statusFilter || table.status === statusFilter));
  const zones = Map.groupBy(loading ? previewTables : filtered, zoneOf);
  const occupied = tables?.filter((table) => table.status === 'ocupada').length ?? 0;
  const free = tables?.filter((table) => table.status === 'libre').length ?? 0;
  const percentage = tables?.length ? Math.round((occupied * 100) / tables.length) : 0;
  const compact = view === 'list';

  useEffect(() => {
    if (!id) {
      if (hadDetail.current && selectedTile.current?.isConnected) selectedTile.current.focus();
      else heading.current.focus();
    }
    hadDetail.current = Boolean(id);
  }, [id]);

  return (
    <div className={layout.layout}>
      <Sidebar />
      <main className={`${layout.main} ${styles.main}`} data-table-workspace>
        <header className={styles.header}>
          <h1 ref={heading} tabIndex={-1}>Mesas</h1>
          <div className={styles.actions}>
            {can(user, views.tableAdmin.permission) &&
              <Link className={styles.action} to={views.tableAdmin.path}>Administrar mesas</Link>}
            <button type="button" className={styles.action} disabled={loading} onClick={refresh}>
              <RefreshCw size={16} aria-hidden="true" />{error ? 'Reintentar' : 'Actualizar mesas'}
            </button>
          </div>
        </header>
        {loading && <p role="status" className={styles.srOnly}>Cargando mesas…</p>}
        {error && <p className={styles.notice} role="alert">{error}</p>}
        {(loading || tables) && (
          <dl className={`${styles.metrics} ${loading ? styles.skeleton : ''}`} aria-hidden={loading || undefined}>
            {[[CircleCheck, 'Libres', free], [CircleDot, 'Ocupadas', occupied], [LayoutGrid, 'Ocupación', `${percentage}%`]]
              .map(([icon, label, value]) => {
                const Icon = icon;
                return (
                  <div key={label}>
                    <dt><Icon size={16} aria-hidden="true" />{label}</dt>
                    <dd>{value}</dd>
                  </div>
                );
              })}
          </dl>
        )}
        <div className={`${styles.workspace} ${id ? styles.hasDetail : ''}`}>
          <div className={styles.board} aria-busy={loading}>
            <div className={styles.toolbar}>
              <div className={styles.switch} role="group" aria-label="Vista de mesas">
                <button type="button" aria-pressed={!compact} onClick={() => setView('floor')}>
                  <LayoutGrid size={17} aria-hidden="true" />Plano
                </button>
                <button type="button" aria-pressed={compact} onClick={() => setView('list')}>
                  <List size={18} aria-hidden="true" />Listado
                </button>
              </div>
              <div className={styles.filters}>
                <label>Zona
                  <select id="table-zone-filter" value={activeZone} disabled={loading || !tables?.length} onChange={(event) => setZoneFilter(event.target.value)}>
                    <option value="">Todas las zonas</option>
                    {[...zoneGroups.keys()].map((zone) => <option key={zone} value={`:${zone}`}>{zone || 'Sin zona'}</option>)}
                  </select>
                </label>
                <label>Estado
                  <select id="table-status-filter" value={statusFilter} disabled={loading || !tables?.length} onChange={(event) => setStatusFilter(event.target.value)}>
                    <option value="">Todos los estados</option>
                    <option value="libre">Libres</option>
                    <option value="ocupada">Ocupadas</option>
                  </select>
                </label>
              </div>
            </div>
            {!compact && <p className={styles.caption}>Distribución automática. Las formas y posiciones son orientativas.</p>}
            {!loading && tables && !zones.size && <p className="empty-state" role="status">
              {tables.length ? 'No hay mesas con estos filtros.' : 'Todavía no hay mesas registradas.'}
            </p>}
            <div className={styles.zones}>
              {[...zones].map(([zone, members], index) => (
                <section className={`${styles.zone} ${compact ? styles.listZone : ''}`}
                  key={zone} aria-labelledby={`table-zone-heading-${index}`} aria-hidden={loading || undefined}>
                  <header className={styles.zoneHeader}>
                    <h2 id={`table-zone-heading-${index}`} className={loading ? styles.loadingHeading : undefined}>{zone || 'Sin zona'}</h2>
                    <span className={loading ? styles.loadingHeading : undefined}>{members.length} {members.length === 1 ? 'mesa' : 'mesas'}</span>
                  </header>
                  <ul className={compact ? styles.list : styles.grid}>
                    {members.map((table) => (
                      <li key={table._id ?? table.number}>
                        <TableTile table={table} compact={compact} selected={table._id === id} loading={loading}
                          onSelect={(event) => { selectedTile.current = event.currentTarget; }} />
                      </li>
                    ))}
                  </ul>
                </section>
              ))}
            </div>
          </div>
          {id && <Detail key={id} id={id} summary={tables?.find((table) => table._id === id)} refreshBoard={refresh} />}
        </div>
      </main>
    </div>
  );
}

function OperationOptions({ operation, tableId, pending }) {
  const assigning = operation === 'assign';
  const { data, loading, error, refresh } = useTables(assigning ? '/tables/waiters' : '/tables', false);
  const options = assigning ? data : data?.filter((table) => table._id !== tableId && table.status === 'libre');
  return (
    <div className={styles.options}>
      <label htmlFor="operation-option">{assigning ? 'Camarero' : 'Mesa de destino'}</label>
      <select id="operation-option" name="option" required defaultValue="" disabled={loading || !!error || !options?.length || pending}>
        <option value="">{assigning ? 'Selecciona un camarero' : 'Selecciona una mesa'}</option>
        {options?.map((option) => (
          <option key={option._id} value={option._id}>{assigning ? option.email : `Mesa ${option.number}`}</option>
        ))}
      </select>
      <div className={styles.optionFeedback}>
        {loading ? <span role="status">Cargando opciones…</span> : error ? (
          <><span role="alert">{error}</span> <button type="button" onClick={refresh}>Reintentar</button></>
        ) : !options?.length ? (
          <span role="status">{assigning ? 'No hay camareros activos.' : 'No hay mesas libres.'}</span>
        ) : <button type="submit" disabled={pending}>{assigning ? 'Asignar' : 'Trasladar'}</button>}
      </div>
    </div>
  );
}

function TableOperations({ table, update, refreshBoard }) {
  const navigate = useNavigate();
  const [operation, setOperation] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const lock = useRef(false);
  const dialog = useRef(null);
  const opening = table.opening;
  const base = `/tables/${table._id}/opening`;
  const labels = { open: 'Abrir mesa', assign: 'Asignar camarero', transfer: 'Trasladar apertura', release: 'Liberar mesa' };
  const operations = !opening ? ['open'] : opening.order ? ['assign', 'transfer'] : ['assign', 'transfer', 'release'];

  async function submit(event) {
    event.preventDefault();
    if (lock.current || !operations.includes(operation)) return;
    const option = new FormData(event.currentTarget).get('option');
    const path = opening ? `${base}/${opening._id}` : base;
    lock.current = true;
    setPending(true);
    setError('');
    try {
      const { data } = !opening ? await axios.post(path)
        : operation === 'assign' ? await axios.patch(`${path}/assignment`, { waiter: option })
        : operation === 'transfer' ? await axios.post(`${path}/transfer`, { destination: option })
        : await axios.delete(path);
      dialog.current?.close();
      refreshBoard(true);
      if (data._id !== table._id) navigate(`${views.tables.path}/${data._id}`);
      else update(data, opening ? operation === 'assign' ? 'Camarero asignado.' : 'Mesa liberada.' : 'Mesa abierta.');
    } catch (failure) {
      setError(failure.response?.data?.message || 'No se pudo completar la operación de mesa');
    } finally {
      lock.current = false;
      setPending(false);
    }
  }

  return (
    <>
      {operations.map((action) => (
        <button key={action} type="button" className={action === 'open' ? layout.primary : undefined} onClick={() => {
          setOperation(action);
          setError('');
          dialog.current.showModal();
        }}>
          {action === 'transfer' && <ArrowLeftRight size={16} aria-hidden="true" />} {labels[action]}
        </button>
      ))}
      <dialog ref={dialog} className={styles.operationDialog} aria-labelledby="operation-title"
        onCancel={(event) => { if (lock.current) event.preventDefault(); }}
        onClose={() => { setOperation(''); setError(''); }}>
        <form className={styles.operationForm} onSubmit={submit}>
          <h2 id="operation-title">{labels[operation]} · Mesa {table.number}</h2>
          {(operation === 'assign' || operation === 'transfer') &&
            <OperationOptions key={operation} operation={operation} tableId={table._id} pending={pending} />}
          {operation === 'release' && <p>La mesa quedará libre para el servicio.</p>}
          {pending && <p role="status">Guardando…</p>}
          {error && <p role="alert">{error}</p>}
          <div className={styles.actions}>
            <button type="button" disabled={pending} onClick={() => dialog.current.close()}>Cerrar</button>
            {(operation === 'open' || operation === 'release') &&
              <button type="submit" disabled={pending || !operations.includes(operation)}>{labels[operation]}</button>}
          </div>
        </form>
      </dialog>
    </>
  );
}

function TableOrder({ id, number, assignedWaiter, onClose, refreshTable }) {
  const { user } = useAuth();
  const { data, loading, error, refresh, update } = usePolling(
    `/orders/${encodeURIComponent(id)}`, 'No se pudo cargar la comanda.',
  );
  return (
    <OrderDetailModal order={data ?? { _id: id, table: { number } }} assignedWaiter={assignedWaiter} loading={loading} error={error}
      showAmounts={can(user, 'orders:amounts')} mayEdit={can(user, 'orders:edit')}
      onClose={onClose} onEdited={(order) => update(current => ({
        ...order, statusHistory: current?.statusHistory, editHistory: current?.editHistory,
      }))}
      onCancelled={(order) => { update(order); refreshTable(); }}
      onRefresh={(invalidate) => { refresh(invalidate); refreshTable(); }} />
  );
}

function Detail({ id, summary, refreshBoard }) {
  const { user } = useAuth();
  const { data: table, loading, error, refresh, update } = useTables(`/tables/${encodeURIComponent(id)}`);
  const [notice, setNotice] = useState('');
  const [composer, setComposer] = useState(null);
  const [accountOrder, setAccountOrder] = useState(null);
  const [selectedOrder, setSelectedOrder] = useState(null);
  const heading = useRef(null);
  const refreshButton = useRef(null);
  const accountButton = useRef(null);
  const orderButton = useRef(null);
  useEffect(() => { heading.current.focus(); }, []);
  const canOperate = can(user, 'tables:operate');
  const canCreate = can(user, 'orders:create');
  const canReadAccount = can(user, 'orders:amounts');
  const operational = canOperate && (table?.status === 'libre' || table?.opening);
  const canStartOrder = canCreate && table?.opening && !table.opening.order;
  const waiter = table?.opening?.waiter?.email;
  const snapshot = table ?? summary;
  const visual = snapshot ?? previewTables[0];
  const order = table?.opening?.order;
  const refreshAll = () => { refresh(true); refreshBoard(true); };
  return (
    <section className={styles.detail} aria-labelledby="selected-table">
      <header className={styles.detailHeader}>
        <h2 ref={heading} id="selected-table" tabIndex={-1}>Detalle de mesa</h2>
        <Link className={styles.action} aria-label="Volver a mesas" to={views.tables.path}><X size={20} aria-hidden="true" /></Link>
      </header>
      {error && <p className={styles.notice} role="alert">{error}</p>}
      {loading && <p role="status" className={styles.srOnly}>Cargando mesa…</p>}
      {(loading || table) && (
        <div className={`${styles.detailContent} ${loading ? styles.skeleton : ''}`}
          data-status={visual.status} aria-hidden={loading || undefined}>
          <div className={styles.detailVisual}>
            <TableShape table={visual} />
            <div>
              <h3>Mesa {visual.number}</h3>
              <TableStatus status={visual.status} />
            </div>
          </div>
          <dl className={styles.facts}>
            <div><dt>Capacidad</dt><dd>{capacityLabel(visual.capacity)}</dd></div>
            <div><dt>Zona</dt><dd>{zoneOf(visual) || 'Sin zona'}</dd></div>
            {canOperate && <div><dt>Camarero</dt><dd>{waiter || (table?.opening ? 'Sin asignar' : 'Sin apertura')}</dd></div>}
          </dl>
          {(canOperate || canCreate || canReadAccount) && (
            <div className={styles.detailActions}>
              {loading && Array.from({ length: visual.status === 'ocupada' ? 4 : 1 }, (_, index) =>
                <span key={index} className={layout.placeholderAction}>Operación</span>)}
              {canStartOrder && <button type="button" className={layout.primary}
                onClick={() => setComposer({ table, visible: true })}>Nueva comanda</button>}
              {can(user, 'orders:read') && order &&
                <button ref={orderButton} type="button" onClick={() => setSelectedOrder(order)}>Ver comanda</button>}
              {canReadAccount && order &&
                <button ref={accountButton} type="button" onClick={() => setAccountOrder(order)}>
                  Ver cuenta interna
                </button>}
              {operational && <TableOperations key={table.opening?._id ?? 'free'} table={table} refreshBoard={refreshBoard} update={(data, message) => {
                update(data);
                setNotice(message);
                refreshButton.current?.focus();
              }} />}
            </div>
          )}
        </div>
      )}
      <button ref={refreshButton} className={styles.action} type="button" aria-disabled={loading} onClick={() => {
        if (!loading) { setNotice(''); refreshAll(); }
      }}><RefreshCw size={16} aria-hidden="true" />{error ? 'Reintentar detalle' : 'Actualizar mesa'}</button>
      {can(user, 'orders:read') && selectedOrder && <TableOrder id={selectedOrder} number={snapshot?.number} assignedWaiter={waiter}
        refreshTable={refreshAll} onClose={() => {
          setSelectedOrder(null);
          (orderButton.current ?? refreshButton.current)?.focus();
        }} />}
      {canReadAccount && accountOrder && <OrderAccount orderId={accountOrder} onSale={() => {
        refreshAll();
      }} onClose={() => {
        setAccountOrder(null);
        (accountButton.current ?? refreshButton.current)?.focus();
      }} />}
      {composer && canCreate && <OrderComposer key={composer.table.opening._id}
        table={composer.table} visible={composer.visible}
        onClose={() => setComposer((current) => current && { ...current, visible: false })}
        onCreated={(order, message) => {
          setComposer(null);
          update(current => current?.opening?._id === composer.table.opening._id
            ? { ...current, opening: { ...current.opening, order: order._id } }
            : current);
          setNotice(message);
          refreshButton.current?.focus();
        }} />}
      <div className={styles.detailNotice} role="status">{notice}</div>
    </section>
  );
}
