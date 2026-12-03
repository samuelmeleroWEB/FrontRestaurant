import { formatMinorAmount } from '../../utils/orderMoney';
import styles from './OrderAccount.module.css';

function AccountLine({ line, currency }) {
  return (
    <li className={styles.line} aria-hidden={!line || undefined}>
      <div>
        <strong>{line ? line.productName : <span className={styles.placeholder} />}</strong>
        <small>{line
          ? `${line.quantity} × ${formatMinorAmount(line.unitPriceMinor, currency)}`
          : <span className={styles.placeholder} />}</small>
      </div>
      <span>{line
        ? formatMinorAmount(line.lineTotalMinor, currency)
        : <span className={styles.placeholder} />}</span>
    </li>
  );
}

export default function AccountLines({ account, loading, error }) {
  const hasLines = !error && account?.lines.length > 0;
  return (
    <div className={styles.breakdown} tabIndex={hasLines ? 0 : undefined}
      role="region" aria-label="Desglose de la cuenta">
      {error ? <p role="alert">{error}</p> : (loading || hasLines) ? (
        <ul aria-hidden={loading || undefined}>
          {loading ? <><AccountLine /><AccountLine /><AccountLine /></> : account.lines.map((line, index) => (
            <AccountLine key={index} line={line} currency={account.currency} />
          ))}
        </ul>
      ) : <p role="status">No hay líneas cobrables.</p>}
    </div>
  );
}
