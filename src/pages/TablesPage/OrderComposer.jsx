import { useEffect, useRef, useState } from 'react';
import { Minus, Plus, ReceiptText, Trash2, X } from 'lucide-react';
import axios from '../../api/axios';
import { useAuth } from '../../context/useAuth';
import { formatMinorAmount, formatOrderTotal } from '../../utils/orderMoney';
import CatalogFilters from '../MenuPage/CatalogFilters';
import { catalogCategories, matchesProduct, productImageUrl } from '../MenuPage/catalog';
import ProductMedia from '../MenuPage/ProductMedia';
import styles from './OrderComposer.module.css';

const decimal = new Intl.NumberFormat('en-US', { useGrouping: false, maximumFractionDigits: 2 });
const quantityIsValid = (quantity) => Number.isSafeInteger(Number(quantity)) && Number(quantity) > 0;
const isLocked = (item) => Boolean(item.servedAt) ||
  (item.requiresKitchen !== false && item.preparationStatus !== 'pendiente');

function priceInMinorUnits(price) {
  if (!Number.isFinite(price) || price < 0) return NaN;
  const [whole, fraction = ''] = decimal.format(price).split('.');
  return Number(whole + fraction.padEnd(2, '0'));
}

export default function OrderComposer({ table, order, visible, onClose, onCreated, onEdited }) {
  const dialog = useRef(null);
  const title = useRef(null);
  const searchInput = useRef(null);
  const summaryTitle = useRef(null);
  const errorMessage = useRef(null);
  const lock = useRef(false);
  const { user } = useAuth();
  const [catalog, setCatalog] = useState({ products: [], attempt: 0 });
  const [attempt, setAttempt] = useState(1);
  const [category, setCategory] = useState('');
  const [query, setQuery] = useState('');
  const [showSummary, setShowSummary] = useState(false);
  const [lines, setLines] = useState(() => order?.items.map((item) => ({
    lineId: item._id,
    product: item.product?._id ?? item.product,
    name: item.productName || item.product?.name || 'Producto desconocido',
    minor: item.unitPriceMinor,
    quantity: String(item.quantity),
    notes: item.notes ?? '',
    requiresKitchen: item.requiresKitchen !== false,
    locked: isLocked(item),
    sent: true,
    sentQuantity: item.quantity,
  })) ?? []);
  const [notes, setNotes] = useState(order?.notes ?? '');
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState(null);
  const canEditLines = !order || Boolean(order.canEditItems);
  const loading = canEditLines && catalog.attempt !== attempt;
  const currency = order?.currency ?? catalog.currency;
  const amount = minor => currency && Number.isSafeInteger(minor) ? formatMinorAmount(minor, currency) : '—';

  useEffect(() => {
    if (visible && !dialog.current.open) {
      dialog.current.showModal();
      title.current.focus();
    }
  }, [visible]);

  useEffect(() => {
    if (failure) errorMessage.current.focus();
  }, [failure]);

  useEffect(() => {
    if (!canEditLines) return;
    const request = new AbortController();
    const options = { signal: request.signal };
    const operation = order ? null : axios.get('/restaurant-settings/operation', options);
    Promise.all([axios.get('/products', options), operation]).then(([{ data }, settings]) => {
      const products = data.map((product) => ({ ...product, minor: priceInMinorUnits(product.price) }));
      if (!request.signal.aborted) setCatalog({ attempt, products, currency: settings?.data.currency });
    }).catch((error) => {
      if (!request.signal.aborted) {
        setCatalog((current) => ({
          ...current, attempt, error: error.response?.data?.message || 'No se pudo cargar la carta',
        }));
      }
    });
    return () => request.abort();
  }, [attempt, canEditLines, order]);

  const products = new Map(catalog.products.map((product) => [product._id, product]));
  const options = catalog.products.filter((product) => matchesProduct(product, category, query));
  const unavailable = (line) => !line.sent &&
    (!products.has(line.product) || products.get(line.product).isAvailable === false);
  const estimate = lines.reduce((total, line) =>
    total + (line.lineId ? line.minor : products.get(line.product)?.minor) * Number(line.quantity), 0);
  const validEstimate = Number.isSafeInteger(estimate) && lines.every(({ quantity }) => quantityIsValid(quantity));
  const orderChanged = ['ORDER_STATUS_CONFLICT', 'ORDER_EDIT_CONFLICT', 'ORDER_NOT_FOUND'].includes(failure?.code);
  const conflict = orderChanged || ['TABLE_OPENING_CONFLICT', 'TABLE_OCCUPIED'].includes(failure?.code);
  const catalogReady = !loading && !catalog.error;
  const linesChanged = canEditLines && (!order || lines.length !== order.items.length ||
    lines.some(({ lineId, quantity, notes }, index) =>
      lineId !== order.items[index]._id || Number(quantity) !== order.items[index].quantity ||
      notes.trim() !== (order.items[index].notes ?? '')));
  const notesChanged = Boolean(order && notes.trim() !== (order.notes ?? ''));
  const validLines = lines.length > 0 && validEstimate && !lines.some(unavailable) &&
    (lines.every((line) => line.lineId) || catalogReady);
  const canSubmit = !conflict && (linesChanged ? validLines : notesChanged);
  const removedLines = canEditLines ? order?.items.filter(({ _id }) => !lines.some((line) => line.lineId === _id)) : [];
  const lineCount = lines.reduce((count, { quantity }) => count + (quantityIsValid(quantity) ? Number(quantity) : 0), 0);
  const total = canEditLines && currency && !loading && validEstimate ? amount(estimate)
    : !canEditLines && order ? formatOrderTotal(order) : '—';
  const sendsToKitchen = lines.some(line => line.requiresKitchen);

  function addProduct(product) {
    if (!catalogReady || lock.current || product.isAvailable === false) return;
    const newLine = {
      key: crypto.randomUUID(), product: product._id, name: product.name, quantity: '1',
      notes: '', requiresKitchen: product.requiresKitchen !== false,
    };
    setLines((current) => {
      const existing = current.find((line) => line.product === product._id && !line.locked && !line.notes.trim());
      if (!existing) return [...current, newLine];
      const quantity = quantityIsValid(existing.quantity) ? Number(existing.quantity) + 1 : 1;
      return quantityIsValid(quantity) ? current.map((line) =>
        line === existing ? { ...line, quantity: String(quantity) } : line) : current;
    });
  }

  function setQuantity(line, quantity) {
    setLines((current) => current.map((item) => item === line ? { ...item, quantity } : item));
  }

  function setLineNotes(line, notes) {
    setLines(current => current.map(item => item === line ? { ...item, notes } : item));
  }

  function toggleSummary() {
    setShowSummary(!showSummary);
    requestAnimationFrame(() => (showSummary ? searchInput.current : summaryTitle.current)?.focus());
  }

  async function submit(event) {
    event.preventDefault();
    if (lock.current || !canSubmit) return;
    lock.current = true;
    setPending(true);
    setFailure(null);
    try {
      const items = lines.map(({ lineId, product, quantity, notes }) => ({
        ...(lineId ? { lineId } : { product }),
        quantity: Number(quantity),
        notes: notes.trim(),
      }));
      if (order) {
        const { data } = await axios.patch(`/orders/${order._id}`, {
          revision: order.editRevision ?? 0,
          ...(linesChanged ? { items } : {}),
          ...(notesChanged ? { notes } : {}),
        });
        dialog.current.close();
        onEdited(data);
      } else {
        const { data } = await axios.post('/orders', {
          table: table._id,
          opening: table.opening._id,
          expectedCurrency: currency,
          items,
          notes: notes.trim(),
        });
        dialog.current.close();
        onCreated(data.order, `Comanda creada. Total confirmado: ${formatOrderTotal(data.order)}.`);
      }
    } catch (error) {
      const data = error.response?.data;
      setFailure({ code: data?.code, message: data?.message ||
        (order ? 'No se pudo editar la comanda' : 'No se pudo crear la comanda') });
      if (['PRODUCT_UNAVAILABLE', 'ORDER_CURRENCY_CHANGED'].includes(data?.code)) setAttempt((current) => current + 1);
    } finally {
      lock.current = false;
      setPending(false);
    }
  }

  return (
    <dialog ref={dialog} className={styles.dialog} aria-labelledby="order-title"
      onClose={() => onClose(orderChanged)} onCancel={(event) => { if (lock.current) event.preventDefault(); }}>
      <form className={styles.form} onSubmit={submit} aria-busy={pending} noValidate>
        <header className={styles.header}>
          <div>
            <h2 id="order-title" ref={title} tabIndex={-1}>
              {order ? 'Editar comanda' : `Nueva comanda · Mesa ${table.number}`}
            </h2>
            <p>{order && <>{order.table?.number ? `Mesa ${order.table.number}` : 'Para llevar'} · </>}
              {order ? 'Edita' : 'Camarero'} {order ? user?.email : table.opening?.waiter?.email ?? user?.email}</p>
          </div>
          <button type="button" className={styles.iconButton} aria-label="Cerrar comanda" disabled={pending}
            onClick={() => dialog.current.close()}><X size={20} aria-hidden="true" /></button>
        </header>
        <div className={styles.workspace} data-summary={showSummary || !canEditLines} data-editable={canEditLines}>
          {canEditLines && <section className={styles.catalog} aria-label="Carta para la comanda">
            <CatalogFilters categories={catalogCategories(catalog.products)} category={category} onCategory={setCategory}
              search={query} onSearch={setQuery} inputRef={searchInput} disabled={!catalogReady || pending} loading={loading} />
            {loading ? (
              <div className={styles.grid} role="status" aria-label="Cargando carta">
                {[0, 1, 2, 3].map((slot) => (
                  <div className={`${styles.tile} ${styles.skeleton}`} key={slot} aria-hidden="true">
                    <ProductMedia skeleton /><div className={styles.tileInfo}><span /><span /></div>
                  </div>
                ))}
              </div>
            ) : catalog.error ? (
              <div className="empty-state"><p role="alert">{catalog.error}</p>
                <button type="button" onClick={() => {
                  searchInput.current.focus();
                  setAttempt((current) => current + 1);
                }}>Reintentar</button></div>
            ) : options.length === 0 ? (
              <p className="empty-state" role="status">{catalog.products.length ? 'Sin coincidencias en la carta.' : 'La carta está vacía.'}</p>
            ) : (
              <div className={styles.grid}>
                {options.map((product, index) => (
                  <button type="button" className={styles.tile} key={product._id}
                    disabled={pending || product.isAvailable === false}
                    aria-label={product.isAvailable === false ? `${product.name}, agotado` : `Añadir ${product.name}`}
                    onClick={() => addProduct(product)}>
                    <ProductMedia src={productImageUrl(product)} eager={index === 0} />
                    <span className={styles.tileInfo}>
                      <strong>{product.name}</strong>
                      <span>
                        {product.isAvailable === false ? 'Agotado' : amount(product.minor)}
                        {product.isAvailable !== false && <Plus size={16} aria-hidden="true" />}
                      </span>
                    </span>
                  </button>
                ))}
              </div>
            )}
          </section>}
          <section id="order-summary" className={styles.summary} aria-labelledby="order-summary-title">
            <h3 ref={summaryTitle} tabIndex={-1} id="order-summary-title"><ReceiptText size={20} aria-hidden="true" /> Resumen</h3>
            {!canEditLines && <p className={styles.muted}>Esta comanda solo permite editar las observaciones.</p>}
            {lines.length === 0 && (
              <p className={`empty-state ${styles.emptySummary}`} data-loading={loading || undefined}>
                {loading ? 'Cargando carta…' : 'Pulsa un plato de la carta para añadirlo.'}
              </p>
            )}
            {[true, false].map((sent) => {
              const group = lines.filter((line) => Boolean(line.sent) === sent);
              if (!group.length) return null;
              return (
                <div className={styles.group} key={String(sent)}>
                  <h4 data-sent={sent}>{sent ? 'Productos guardados' : 'Productos por añadir'}</h4>
                  <ul className={styles.lines}>
                    {group.map((line, index) => {
                      const unit = line.lineId ? line.minor : products.get(line.product)?.minor;
                      return (
                        <li key={line.lineId ?? line.key ?? index}>
                          <div className={styles.lineTitle}>
                            <strong>{line.name}</strong>
                            <span>{canEditLines ? amount(unit * Number(line.quantity)) : `${line.quantity} ud.`}</span>
                          </div>
                          {Number.isSafeInteger(unit) && <p className={styles.muted}>{amount(unit)} / ud.</p>}
                          <p className={styles.muted}>{line.requiresKitchen ? 'Preparación en cocina' : 'Servicio directo en sala'}
                            {line.locked && ' · Edición bloqueada'}</p>
                          {catalogReady && unavailable(line) && <p role="alert">Plato agotado o retirado</p>}
                          {sent && Number(line.quantity) !== line.sentQuantity &&
                            <p className={styles.muted}>Cantidad enviada {line.sentQuantity} · cambio por guardar</p>}
                          {canEditLines && !line.locked ? <label className={styles.notes}>Observación de {line.name}
                            <textarea maxLength={500} rows={2} value={line.notes} readOnly={pending}
                              onChange={event => setLineNotes(line, event.target.value)} />
                          </label> : line.notes && <p>{line.notes}</p>}
                          {canEditLines && !line.locked && <div className={styles.quantity}>
                            <button type="button" className={styles.iconButton} aria-label={`Reducir cantidad de ${line.name}`}
                              disabled={pending || Number(line.quantity) <= 1} onClick={() => setQuantity(line, String(Number(line.quantity) - 1))}>
                              <Minus size={16} aria-hidden="true" />
                            </button>
                            <input type="number" inputMode="numeric" min="1" max={Number.MAX_SAFE_INTEGER} step="1" required
                              aria-label={`Cantidad de ${line.name}`} value={line.quantity} readOnly={pending}
                              onChange={(event) => setQuantity(line, event.target.value)} />
                            <button type="button" className={styles.iconButton} aria-label={`Aumentar cantidad de ${line.name}`}
                              disabled={pending || Number(line.quantity) >= Number.MAX_SAFE_INTEGER} onClick={() =>
                                setQuantity(line, String(quantityIsValid(line.quantity) ? Number(line.quantity) + 1 : 1))}>
                              <Plus size={16} aria-hidden="true" />
                            </button>
                            <button type="button" className={`${styles.iconButton} ${styles.remove}`} aria-label={`Quitar ${line.name}`}
                              disabled={pending} onClick={() => {
                                setLines((current) => current.filter((item) => item !== line));
                                summaryTitle.current.focus();
                              }}><Trash2 size={16} aria-hidden="true" /></button>
                          </div>}
                        </li>
                      );
                    })}
                  </ul>
                </div>
              );
            })}
            {Boolean(removedLines?.length) && <div className={styles.group}>
              <h4>Retiradas por guardar</h4>
              <ul className={styles.lines}>
                {removedLines.map((item) => <li key={item._id}>
                  {item.quantity} × {item.productName || item.product?.name || 'Producto desconocido'}
                </li>)}
              </ul>
            </div>}
              <label className={styles.notes}>Observaciones generales
                <textarea maxLength={500} rows={3} value={notes} readOnly={pending}
                  onChange={(event) => setNotes(event.target.value)} />
              </label>
          </section>
        </div>
        <footer className={styles.footer}>
          <div ref={errorMessage} tabIndex={-1} className={styles.feedback}>
            {failure && <p role="alert">{failure.message}</p>}
            {!failure && order && canEditLines && lines.length === 0 &&
              <p role="status">La comanda debe tener al menos un plato.</p>}
            {!failure && canEditLines && lines.length > 0 && !validEstimate && !lines.some(unavailable) &&
              <p role="status">Revisa las cantidades y el importe estimado.</p>}
          </div>
          <div className={styles.total} role="status">
            <span>{lineCount} ud. · {canEditLines ? 'Total estimado' : 'Total'}</span>
            <output aria-live="off">{total}</output>
          </div>
          <div className={styles.actions}>
            {canEditLines && <button type="button" className={styles.summaryToggle} aria-expanded={showSummary}
              aria-controls="order-summary" onClick={toggleSummary}>
              {showSummary ? 'Volver a la carta' : 'Ver resumen'}
            </button>}
            <button type="submit" className={styles.primary} aria-disabled={pending || !canSubmit}>
              {pending ? 'Guardando…' : order ? 'Guardar cambios' : sendsToKitchen ? 'Enviar a cocina' : 'Crear comanda'}
            </button>
          </div>
        </footer>
      </form>
    </dialog>
  );
}
