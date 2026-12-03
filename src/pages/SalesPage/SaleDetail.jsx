import { useEffect, useId, useRef } from 'react';
import AccountLines from '../../components/OrderDetailModal/AccountLines';
import { formatMinorAmount } from '../../utils/orderMoney';
import { paymentLabel, saleDate } from '../../utils/saleDisplay';
import { usePolling } from '../../utils/usePolling';
import styles from './SalesPage.module.css';

function SaleLines({ sale }) {
  const { data, loading, error, refresh } = usePolling(
    `/orders/${encodeURIComponent(sale.order)}/account`,
    'No se pudo cargar el desglose de la venta.',
    { periodic: false },
  );
  return (
    <section aria-busy={loading}>
      <h3>Detalle de la comanda</h3>
      {loading && <p className={styles.srOnly} role="status">Cargando desglose…</p>}
      <AccountLines account={data} loading={loading} error={error} />
      {error && <button type="button" onClick={() => refresh()}>Reintentar desglose</button>}
    </section>
  );
}

export default function SaleDetail({ sale, timeZone, showLines, onClose }) {
  const titleId = useId();
  const dialog = useRef(null);
  useEffect(() => {
    const element = dialog.current;
    element.showModal();
    return () => element.close();
  }, []);

  return (
    <dialog ref={dialog} className={styles.detail} aria-labelledby={titleId}
      onClose={() => { if (!dialog.current?.open) onClose(); }}>
      <header className={styles.sectionHeading}>
        <h2 id={titleId}>Detalle de venta</h2>
        <button type="button" onClick={() => dialog.current.close()} autoFocus>Cerrar detalle</button>
      </header>
      <dl className={styles.detailFields}>
        <div><dt>Importe cobrado</dt><dd className={styles.detailAmount}>{formatMinorAmount(sale.amountMinor, sale.currency)}</dd></div>
        <div><dt>Medio de cobro</dt><dd>{paymentLabel(sale.method)}</dd></div>
        <div><dt>Fecha de cierre</dt><dd><time dateTime={sale.at}>{saleDate(sale, timeZone)}</time></dd></div>
        <div><dt>Zona horaria</dt><dd>{sale.timeZone ?? timeZone}</dd></div>
        <div><dt>Referencia de venta</dt><dd>{sale._id}</dd></div>
        <div><dt>Referencia de pedido</dt><dd>{sale.order}</dd></div>
        <div><dt>Referencia de mesa</dt><dd>{sale.table}</dd></div>
        <div><dt>Referencia de cobro</dt><dd>{sale.payment}</dd></div>
      </dl>
      {showLines && <SaleLines sale={sale} />}
    </dialog>
  );
}
