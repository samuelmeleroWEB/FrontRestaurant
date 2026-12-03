import { ArrowUpRight, CircleCheck, CircleDot, UsersRound } from 'lucide-react';
import { Link } from 'react-router-dom';
import { views } from '../../access';
import { capacityLabel } from './tablePresentation';
import styles from './TablePanel.module.css';

export function TableStatus({ status }) {
  const occupied = status === 'ocupada';
  const Icon = occupied ? CircleDot : CircleCheck;
  return (
    <span className={`${styles.badge} ${occupied ? styles.occupied : styles.available}`}>
      <Icon size={15} aria-hidden="true" />
      {occupied ? 'Ocupada' : 'Libre'}
    </span>
  );
}

// The API has no shape or position. The symbols only encode capacity and state.
export function TableShape({ table }) {
  const capacity = Math.min(table.capacity ?? 0, 16);
  const round = capacity <= 4;
  const chairs = Array.from({ length: capacity }, (_, index) => {
    if (round) {
      return <rect key={index} x="66" y="6" width="18" height="13" rx="4"
        transform={`rotate(${(360 * index) / capacity} 75 58)`} />;
    }
    const top = index % 2 === 0;
    const sideCount = top ? Math.ceil(capacity / 2) : Math.floor(capacity / 2);
    const x = 26 + (98 * (Math.floor(index / 2) + 0.5)) / sideCount;
    return <rect key={index} x={x - 5} y={top ? 14 : 89} width="10" height="13" rx="3" />;
  });
  const name = String(table.number);
  return (
    <svg className={styles.shape} viewBox="0 0 150 116" aria-hidden="true">
      <g className={styles.chairs}>{chairs}</g>
      {round ? <circle className={styles.surface} cx="75" cy="58" r="34" />
        : <rect className={styles.surface} x="24" y="32" width="102" height="52" rx="9" />}
      {name.length <= 8 && <text x="75" y="58" textAnchor="middle" dominantBaseline="central"
        fontSize={name.length > 4 ? 12 : 23}>{name}</text>}
    </svg>
  );
}

export function TableTile({ table, compact, selected, loading, onSelect }) {
  const className = `${styles.tile} ${compact ? styles.compact : styles.floorTile} ${loading ? styles.skeleton : ''}`;
  const content = (
    <>
      {!compact && <TableShape table={table} />}
      <strong className={styles.tableName}>Mesa {table.number}</strong>
      <span className={styles.capacity}><UsersRound size={15} aria-hidden="true" />{capacityLabel(table.capacity)}</span>
      <TableStatus status={table.status} />
      {compact && <ArrowUpRight className={styles.rowArrow} size={17} aria-hidden="true" />}
    </>
  );
  const status = table.status === 'ocupada' ? 'ocupada' : 'libre';
  if (loading) return <div className={className} aria-hidden="true">{content}</div>;
  return (
    <Link className={className} data-status={status} aria-current={selected ? 'true' : undefined}
      aria-label={`Mesa ${table.number}, ${capacityLabel(table.capacity)}, ${status}`}
      to={`${views.tables.path}/${table._id}`} onClick={onSelect}>
      {content}
    </Link>
  );
}
