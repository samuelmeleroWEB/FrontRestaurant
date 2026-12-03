import { useEffect, useState } from 'react';
import { CalendarDays } from 'lucide-react';
import api from '../../api/axios';
import styles from './HomePage.module.css';

const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export default function RestaurantHours({ revision, title, heading, summary, children }) {
  const [result, setResult] = useState(null);
  useEffect(() => {
    const controller = new AbortController();
    api.get('/restaurant-settings/operation', { signal: controller.signal, timeout: 10_000 }).then(({ data }) => {
      if (!controller.signal.aborted) setResult({ data });
    }).catch(error => {
      if (!controller.signal.aborted) setResult({ error: error.response?.data?.message || 'Horario no disponible' });
    });
    return () => controller.abort();
  }, [revision]);

  const { data, error } = result ?? {};
  const timeZone = data?.timeZone ?? 'Europe/Madrid';
  const now = new Date();
  const date = new Intl.DateTimeFormat('es-ES', { dateStyle: 'full', timeZone }).format(now);
  let schedule;
  if (data?.configured) {
    const format = new Intl.DateTimeFormat('en-GB', { timeZone, weekday: 'short' });
    const day = days.indexOf(format.format(now));
    const today = data.hours[day];
    const yesterday = data.hours[(day + 6) % 7];
    const previous = yesterday?.closes < yesterday?.opens && yesterday.closes !== '00:00'
      ? `00:00–${yesterday.closes}` : null;
    const current = today && `${today.opens}–${today.closes}${today.closes < today.opens ? ' (día siguiente)' : ''}`;
    schedule = [previous, current].filter(Boolean).join(' y ') || 'Cerrado';
  }

  return (
    <header className={styles.serviceHeader}>
      <p className={styles.serviceDate}><CalendarDays size={16} aria-hidden="true" />{date}</p>
      <div className={styles.serviceTitle}>
        <h1 className={styles.title} ref={heading} tabIndex={-1}>{title}</h1>
        {children}
      </div>
      <div className={styles.serviceMeta}>
        {!result && <span className={styles.metaSkeleton} role="status" aria-label="Cargando horario" />}
        {data?.configured && <span><strong>{data.name}</strong> · Horario de hoy · {schedule}</span>}
        {error && <span role="alert">{error}</span>}
        {summary && <span>{summary}</span>}
      </div>
    </header>
  );
}
