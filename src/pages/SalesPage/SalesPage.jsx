import { useEffect, useRef, useState } from 'react';
import { Download } from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
import api from '../../api/axios';
import { can } from '../../access';
import Sidebar from '../../components/Sidebar/Sidebar';
import { useAuth } from '../../context/useAuth';
import { formatMinorAmount } from '../../utils/orderMoney';
import { paymentLabel, paymentMethods, saleDate } from '../../utils/saleDisplay';
import SaleDetail from './SaleDetail';
import SalesStatistics from './SalesStatistics';
import styles from './SalesPage.module.css';

const pageSize = 10;
const quantities = new Intl.NumberFormat('es-ES');

function SalesSummary({ sales, loading, error, page, hasNext }) {
  const [chosenCurrency, setChosenCurrency] = useState('');
  const totals = new Map();
  for (const { currency, amountMinor } of sales) {
    const total = totals.get(currency) ?? { count: 0n, amount: 0n };
    total.count++;
    total.amount += BigInt(amountMinor);
    totals.set(currency, total);
  }
  const currencies = [...totals.keys()].sort();
  const currency = totals.has(chosenCurrency) ? chosenCurrency : currencies[0];
  const total = totals.get(currency);
  const values = total ? [
    formatMinorAmount(total.amount, currency),
    quantities.format(total.count),
    formatMinorAmount((total.amount + total.count / 2n) / total.count, currency),
  ] : ['—', error || loading ? '—' : '0', '—'];

  return (
    <section className={styles.summary} aria-labelledby="sales-summary" aria-busy={loading}>
      <div className={styles.sectionHeading}>
        <div>
          <h2 id="sales-summary">Resumen de ventas</h2>
          <p>{page > 1 || hasNext ? 'Ventas de la página actual' : 'Ventas de los resultados filtrados'}</p>
        </div>
        {currencies.length > 1 && <select aria-label="Moneda del resumen" value={currency}
          onChange={event => setChosenCurrency(event.target.value)}>
          {currencies.map(code => <option key={code}>{code}</option>)}
        </select>}
      </div>
      <dl className={styles.metrics}>
        {['Facturación', 'Número de ventas', 'Ticket medio'].map((label, index) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{loading ? <span className={styles.bar} aria-hidden="true" /> : values[index]}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

function SalesTable({ sales, loading, timeZone, onSelect }) {
  return (
    <table className={styles.table} aria-label="Ventas registradas">
      <colgroup><col /><col className={styles.methodColumn} /><col className={styles.amountColumn} /></colgroup>
      <thead>
        <tr><th scope="col">Fecha y venta</th><th scope="col">Método</th><th scope="col">Total</th></tr>
      </thead>
      <tbody>
        {loading ? Array.from({ length: pageSize }, (_, index) => (
          <tr key={index} aria-hidden="true" data-skeleton>
            <td><span className={styles.bar} /><span className={styles.bar} /></td>
            <td><span className={styles.bar} /></td>
            <td><span className={styles.bar} /></td>
          </tr>
        )) : sales.map(sale => (
          <tr key={sale._id}>
            <td>
              <button type="button" className={styles.saleLink} onClick={() => onSelect(sale)}
                aria-label={`Ver venta ${sale._id.slice(-8)}, ${saleDate(sale, timeZone)}`}>
                <time dateTime={sale.at} title={sale.timeZone ?? timeZone}>{saleDate(sale, timeZone)}</time>
                <span className={styles.reference}>Venta {sale._id.slice(-8)}</span>
              </button>
            </td>
            <td><span className={styles.method} data-method={sale.method}>{paymentLabel(sale.method)}</span></td>
            <td>{formatMinorAmount(sale.amountMinor, sale.currency)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function exportResponse(data, headers) {
  return headers.get('Content-Type')?.includes('application/json') ? JSON.parse(data) : data;
}

function SalesHistory({ heading }) {
  const { user } = useAuth();
  const [request, setRequest] = useState({ filters: {}, page: 1 });
  const [result, setResult] = useState(null);
  const [exporting, setExporting] = useState(false);
  const [exportMessage, setExportMessage] = useState(null);
  const [selectedSale, setSelectedSale] = useState(null);
  const exportRequest = useRef(null);

  useEffect(() => {
    return () => exportRequest.current?.abort();
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const params = { ...request.filters, page: request.page };
    api.get('/sales', { params, signal: controller.signal }).then(({ data }) => {
      if (!controller.signal.aborted) setResult({ request, data });
    }).catch(error => {
      if (!controller.signal.aborted) {
        setResult({ request, error: error.response?.data?.message || 'No se pudieron cargar las ventas' });
      }
    });
    return () => controller.abort();
  }, [request]);

  const current = result?.request === request ? result : null;
  const loading = !current;
  const sales = current?.data?.sales ?? [];
  const changePage = page => {
    setExportMessage(null);
    setRequest(previous => ({ ...previous, page }));
  };

  const applyFilters = event => {
    event.preventDefault();
    if (exportRequest.current) return;
    const fields = new FormData(event.currentTarget);
    const filters = Object.fromEntries([...fields].filter(([, value]) => value !== ''));
    setExportMessage(null);
    setRequest({ filters, page: 1 });
  };

  const download = async () => {
    if (exportRequest.current || !current?.data) return;
    const controller = new AbortController();
    exportRequest.current = controller;
    setExporting(true);
    setExportMessage(null);
    try {
      const { data } = await api.get('/sales/export.csv', {
        params: request.filters, signal: controller.signal, responseType: 'text',
        transformResponse: [exportResponse],
      });
      if (controller.signal.aborted) return;
      const csv = data.startsWith('\uFEFF') ? data : '\uFEFF' + data;
      const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
      const link = document.createElement('a');
      link.href = url;
      link.download = 'ventas.csv';
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      setExportMessage({ text: 'Descarga iniciada' });
    } catch (error) {
      if (!controller.signal.aborted) {
        setExportMessage({ error: true, text: error.response?.data?.message || 'No se pudo descargar el CSV' });
      }
    } finally {
      exportRequest.current = null;
      if (!controller.signal.aborted) setExporting(false);
    }
  };

  const canGoBack = request.page > 1 && !loading && !exporting;
  const canGoNext = current?.data?.hasNext && !exporting;

  return (
    <>
        <form className={styles.filters} onSubmit={applyFilters}>
          <label htmlFor="sales-from">Desde<input id="sales-from" name="from" type="date" /></label>
          <label htmlFor="sales-to">Hasta<input id="sales-to" name="to" type="date" /></label>
          <label htmlFor="sales-method">
            Método
            <select id="sales-method" name="method">
              <option value="">Todos</option>
              {Object.entries(paymentMethods).map(([value, { label }]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </label>
          <button type="submit" className={styles.primary} aria-disabled={exporting}>Aplicar filtros</button>
        </form>

        <SalesSummary sales={sales} loading={loading} error={current?.error} page={request.page} hasNext={current?.data?.hasNext} />

        <div className={styles.toolbar}>
          <h2>Operaciones</h2>
          <button type="button" className={styles.export} onClick={download} aria-disabled={exporting || !current?.data}>
            <Download size={17} aria-hidden="true" /> Descargar CSV
          </button>
          <nav className={styles.pagination} aria-label="Paginación de ventas">
            <button type="button" aria-disabled={!canGoBack} onClick={() => canGoBack && changePage(request.page - 1)}>
              Anterior
            </button>
            <span>Página {request.page}</span>
            <button type="button" aria-disabled={!canGoNext} onClick={() => canGoNext && changePage(request.page + 1)}>
              Siguiente
            </button>
          </nav>
        </div>
        <div className={styles.downloadStatus}>
          <span role="status">{exporting ? 'Exportando…' : exportMessage?.error ? '' : exportMessage?.text}</span>
          <span role="alert">{exportMessage?.error ? exportMessage.text : ''}</span>
        </div>

        <p className={styles.srOnly} role="status">
          {loading ? 'Cargando ventas…' : current.data ? `Página ${request.page}. Ventas mostradas: ${sales.length}` : ''}
        </p>
        <section className={styles.results} aria-label="Resultados" aria-busy={loading}>
          <SalesTable sales={sales} loading={loading} timeZone={current?.data?.timeZone} onSelect={setSelectedSale} />
          {current?.error && (
            <div className={styles.notice}>
              <p role="alert">{current.error}</p>
              <button type="button" onClick={() => {
                heading.current.focus();
                changePage(request.page);
              }}>Reintentar</button>
            </div>
          )}
          {current?.data && sales.length === 0 && <p className={styles.notice}>No hay ventas para estos filtros.</p>}
        </section>
        {selectedSale && <SaleDetail sale={selectedSale} timeZone={current?.data?.timeZone}
          showLines={can(user, 'orders:amounts')} onClose={() => setSelectedSale(null)} />}
    </>
  );
}

export default function SalesPage() {
  const [params] = useSearchParams();
  const statistics = params.get('vista') === 'estadisticas';
  const heading = useRef(null);
  useEffect(() => { heading.current.focus(); }, [statistics]);

  return (
    <div className={styles.layout}>
      <Sidebar />
      <main className={styles.main}>
        <header className={styles.header}>
          <h1 ref={heading} tabIndex={-1}>{statistics ? 'Estadísticas de ventas' : 'Historial de ventas'}</h1>
          <p>{statistics
            ? 'Análisis de los cierres registrados en los últimos siete días.'
            : 'Las fechas y los filtros usan la zona horaria registrada en cada venta.'}</p>
          <nav className={styles.views} aria-label="Vistas de ventas">
            <Link to="/ventas" aria-current={statistics ? undefined : 'page'}>Historial</Link>
            <Link to="/ventas?vista=estadisticas" aria-current={statistics ? 'page' : undefined}>Estadísticas</Link>
          </nav>
        </header>
        {statistics ? <SalesStatistics /> : <SalesHistory heading={heading} />}
      </main>
    </div>
  );
}
