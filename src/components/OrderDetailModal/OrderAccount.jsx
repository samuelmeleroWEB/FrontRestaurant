import { createElement, useEffect, useId, useRef, useState } from 'react';
import { CheckCircle2 } from 'lucide-react';
import axios from '../../api/axios';
import { formatMinorAmount } from '../../utils/orderMoney';
import { paymentLabel, paymentMethods, saleDate } from '../../utils/saleDisplay';
import { usePolling } from '../../utils/usePolling';
import AccountLines from './AccountLines';
import styles from './OrderAccount.module.css';

function PaymentOptions({ loading, method, onChange, disabled, controls, name }) {
  return (
    <fieldset className={styles.methods} disabled={disabled || loading} ref={controls} aria-hidden={loading || undefined}>
      <legend>Medio de cobro</legend>
      <div className={styles.options}>
        {Object.entries(paymentMethods).map(([value, { label, Icon }]) => loading
          ? <span className={styles.option} key={value}><span className={styles.placeholder} /></span>
          : <label className={styles.option} key={value}>
            {createElement(Icon, { size: 20, 'aria-hidden': true })}
            <span>{label}</span>
            <input type="radio" name={name} value={value} checked={method === value} onChange={onChange} />
          </label>)}
      </div>
    </fieldset>
  );
}

export default function OrderAccount({ orderId, onClose, onSale }) {
  const titleId = useId();
  const methodId = useId();
  const dialog = useRef(null);
  const closeButton = useRef(null);
  const submitButton = useRef(null);
  const methodControls = useRef(null);
  const attempt = useRef(null);
  const sending = useRef(false);
  const saleReported = useRef(false);
  const [method, setMethod] = useState('cash');
  const [submitting, setSubmitting] = useState(false);
  const [paymentError, setPaymentError] = useState(null);
  const orderPath = `/orders/${encodeURIComponent(orderId)}`;
  function restorePaymentFocus() {
    if (submitButton.current === document.activeElement || methodControls.current?.contains(document.activeElement)) {
      closeButton.current?.focus();
    }
  }
  function reportSale(sale) {
    if (!sale || saleReported.current) return;
    saleReported.current = true;
    onSale?.(sale);
  }
  const { data: account, loading, error, refresh, update } = usePolling(
    `${orderPath}/account`,
    'No se pudo cargar la cuenta interna.',
    { onData: data => {
      if (!data.canRegisterPayment && !data.canFinalizePayment) restorePaymentFocus();
      reportSale(data.sale);
    } },
  );
  const currency = !error && account?.currency;
  const hasLines = currency && account.lines.length > 0;
  const payment = account?.payment;
  const sale = account?.sale;
  const canRegister = !error && account?.canRegisterPayment;
  const canFinalize = !error && account?.canFinalizePayment;

  async function registerPayment(event) {
    event.preventDefault();
    if ((!canRegister && !canFinalize) || sending.current) return;
    let payload;
    if (canFinalize) {
      payload = { paymentId: payment._id };
    } else {
      const accountRevision = account.revision;
      if (attempt.current?.method !== method || attempt.current.accountRevision !== accountRevision) {
        attempt.current = { method, accountRevision, idempotencyKey: crypto.randomUUID() };
      }
      payload = attempt.current;
    }

    sending.current = true;
    setSubmitting(true);
    setPaymentError(null);
    try {
      const { data } = await axios.post(`${orderPath}/payment`, payload, { timeout: 10_000 });
      restorePaymentFocus();
      update(current => ({ ...current, ...data, canRegisterPayment: false, canFinalizePayment: false }));
      reportSale(data.sale);
    } catch (failure) {
      setPaymentError(failure.response?.data?.message || 'No se pudo confirmar el cobro. Actualiza la cuenta o reintenta.');
      refresh(true);
    } finally {
      sending.current = false;
      setSubmitting(false);
    }
  }

  useEffect(() => {
    const element = dialog.current;
    element.showModal();
    closeButton.current.focus();
    return () => element.close();
  }, []);

  function closeAccount(event) {
    event.preventDefault();
    event.stopPropagation();
    dialog.current.close();
  }

  return (
    <dialog ref={dialog} className={styles.dialog} aria-labelledby={titleId}
      onCancel={closeAccount}
      onKeyDown={(event) => { if (event.key === 'Escape') closeAccount(event); }}
      onClose={(event) => {
        event.stopPropagation();
        if (!dialog.current?.open) onClose();
      }}>
      <header className={styles.header}>
        <h2 id={titleId}>Cuenta interna</h2>
        <div className={styles.actions}>
          <button type="button" disabled={loading} onClick={() => refresh(true)}>
            {error ? 'Reintentar' : 'Actualizar'}
          </button>
          <button ref={closeButton} type="button" onClick={() => dialog.current.close()}>Cerrar cuenta</button>
        </div>
      </header>
      {loading && <div role="status" className={styles.srOnly}>Cargando cuenta interna…</div>}
      <div className={styles.workspace}>
        <section className={styles.summary} aria-busy={loading}>
          <div className={styles.ticketHeading}>
            <h3>{sale ? 'Resumen de operación' : 'Detalle de la comanda'}</h3>
            <span>{currency || (loading ? <span className={styles.placeholder} /> : '—')}</span>
          </div>
          <AccountLines account={account} loading={loading} error={error} />
          <p className={styles.total}><strong>Total</strong><strong>{currency
            ? formatMinorAmount(account.totalMinor, currency)
            : loading ? <span className={styles.placeholder} /> : '—'}</strong></p>
        </section>
        <section className={styles.payment} aria-label="Cobro" aria-busy={loading || submitting}>
          <h3>Cobro</h3>
          {loading && <div aria-hidden="true">
            <PaymentOptions loading />
            <div className={styles.actionPlaceholder}><span className={styles.placeholder} /></div>
          </div>}
          {(canRegister || canFinalize) && <form onSubmit={registerPayment}>
            {canFinalize ? <p className={styles.paymentRecorded}>
              <strong>Cobro pendiente de cierre</strong>
              <span>{paymentLabel(payment.method)}</span>
            </p> : <PaymentOptions method={method} disabled={submitting} controls={methodControls} name={methodId}
              onChange={event => {
                attempt.current = null;
                setMethod(event.target.value);
                setPaymentError(null);
              }} />}
            <button className={styles.primary} type="submit" ref={submitButton} aria-disabled={submitting}>
              {submitting ? 'Cerrando…' : canFinalize ? 'Finalizar venta' : 'Cobrar y cerrar'}
            </button>
          </form>}
          {payment && !canFinalize && <>
            <div className={sale ? styles.confirmed : styles.paymentRecorded} role="status">
              {sale && <CheckCircle2 size={20} aria-hidden="true" />}
              <div>
                <strong>{sale ? 'Venta registrada' : 'Cobro pendiente de cierre'}</strong>
                {sale && <span>Mesa cerrada y liberada</span>}
              </div>
            </div>
            <dl className={styles.receipt}>
              <div><dt>Medio de cobro</dt><dd>{paymentLabel(payment.method)}</dd></div>
              <div><dt>Importe cobrado</dt><dd>{formatMinorAmount(payment.amountMinor, payment.currency)}</dd></div>
              {sale && <div><dt>Fecha de cierre</dt><dd><time dateTime={sale.at}>{saleDate(sale)}</time></dd></div>}
            </dl>
            {sale && <p className={styles.receiptNote}>Resumen interno de la operación. Sin validez fiscal.</p>}
          </>}
          {!loading && !error && hasLines && !canRegister && !payment && <p>{account.awaitingDirectService
            ? 'Confirma el servicio de los productos de sala en la comanda para habilitar el cobro.'
            : 'No hay un cobro disponible para este pedido.'}</p>}
          {paymentError && !sale && <p role="alert">{paymentError}</p>}
        </section>
      </div>
    </dialog>
  );
}
