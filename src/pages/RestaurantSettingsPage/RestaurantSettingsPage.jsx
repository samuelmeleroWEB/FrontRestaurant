import { useEffect, useRef, useState } from 'react';
import { CalendarDays, Globe2, MapPin, Store } from 'lucide-react';
import surface from '../AccountSurfaces.module.css';
import api from '../../api/axios';
import Sidebar from '../../components/Sidebar/Sidebar';
import styles from './RestaurantSettingsPage.module.css';

const endpoint = '/restaurant-settings';
const days = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];
const placeholder = { name: '', address: '', phone: '', currency: '', timeZone: '', hours: days.map(() => null) };

export default function RestaurantSettingsPage() {
  const title = useRef(null);
  const saving = useRef(false);
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState(null);
  const [draft, setDraft] = useState(null);
  const [feedback, setFeedback] = useState(null);

  useEffect(() => { title.current.focus(); }, []);

  useEffect(() => {
    const controller = new AbortController();
    api.get(endpoint, { signal: controller.signal, timeout: 10_000 }).then(({ data }) => {
      if (controller.signal.aborted) return;
      setDraft(data.settings);
      setResult({ ...data, attempt });
    }).catch(error => {
      if (!controller.signal.aborted) setResult({
        attempt, error: error.response?.data?.message || 'No se pudo cargar la configuración',
      });
    });
    return () => controller.abort();
  }, [attempt]);

  const loading = result?.attempt !== attempt;
  const loadError = !loading && result.error;
  const current = draft ?? placeholder;
  const dirty = Boolean(draft && result?.settings && Object.keys(placeholder).some(field =>
    field === 'hours' ? draft.hours.some((interval, index) => {
      const saved = result.settings.hours[index];
      return interval?.opens !== saved?.opens || interval?.closes !== saved?.closes;
    }) : draft[field] !== result.settings[field]));
  const setField = (field, value) => {
    setFeedback(null);
    setDraft(previous => ({ ...previous, [field]: value }));
  };

  function setInterval(day, interval) {
    setField('hours', current.hours.map((value, index) => index === day ? interval : value));
  }

  async function submit(event) {
    event.preventDefault();
    if (saving.current || loading || loadError || (result.configured && !dirty)) return;
    saving.current = true;
    setFeedback({ pending: true });
    try {
      const { data } = await api.put(endpoint, draft, { timeout: 10_000 });
      setDraft(data.settings);
      setResult(previous => ({ ...previous, ...data }));
      setFeedback({ text: 'Configuración guardada.' });
    } catch (error) {
      setFeedback({ error: error.response?.data?.message || 'No se pudo guardar la configuración' });
    } finally {
      saving.current = false;
    }
  }

  return (
    <div className={surface.layout}>
      <Sidebar />
      <main className={surface.main}>
        <header className={surface.header}>
          <h1 ref={title} tabIndex={-1}>Configuración del restaurante</h1>
          <p>Identidad, datos de contacto y horario de apertura.</p>
        </header>
        <div className={styles.notice}>
          {loadError ? <>
            <p role="alert">{loadError}</p>
            <button type="button" onClick={() => {
              title.current.focus();
              setAttempt(value => value + 1);
            }}>Reintentar</button>
          </> : <p role="status">{loading ? 'Cargando configuración…' :
            !result.configured ? 'Aún no se ha guardado la configuración.' : ''}</p>}
        </div>

        <form className={styles.form} onSubmit={submit} aria-busy={loading || feedback?.pending}
          inert={Boolean(loading || loadError)} data-skeleton={loading || undefined} hidden={Boolean(loadError)}>
          <fieldset className={`${surface.panel} ${styles.section}`} disabled={feedback?.pending}>
            <legend><Store size={20} aria-hidden="true" /> Datos del restaurante</legend>
            <label className={surface.field}>Nombre del restaurante
              <input value={current.name} required maxLength={120}
                onChange={event => setField('name', event.target.value)} />
            </label>
            <section className={styles.subsection} aria-labelledby="settings-contact">
              <h2 id="settings-contact"><MapPin size={18} aria-hidden="true" /> Contacto</h2>
              <div className={styles.fields}>
                <label className={surface.field}>Dirección
                  <input value={current.address} autoComplete="street-address" maxLength={240}
                    onChange={event => setField('address', event.target.value)} />
                </label>
                <label className={surface.field}>Teléfono
                  <input type="tel" value={current.phone} autoComplete="tel" maxLength={40}
                    onChange={event => setField('phone', event.target.value)} />
                </label>
              </div>
            </section>
            <section className={styles.subsection} aria-labelledby="settings-region">
              <h2 id="settings-region"><Globe2 size={18} aria-hidden="true" /> Moneda y zona horaria</h2>
              <div className={styles.fields}>
                <label className={surface.field}>Moneda
                  <select value={current.currency} onChange={event => setField('currency', event.target.value)}>
                    {result?.options?.currencies.map(code => <option key={code}>{code}</option>)}
                  </select>
                </label>
                <label className={surface.field}>Zona horaria
                  <select value={current.timeZone} onChange={event => setField('timeZone', event.target.value)}>
                    {result?.options?.timeZones.map(zone => <option key={zone}>{zone}</option>)}
                  </select>
                </label>
              </div>
              <p>Los nuevos pedidos usan la moneda y la zona horaria elegidas. Los precios de carta mantienen su importe numérico.</p>
            </section>
          </fieldset>

          <fieldset className={`${surface.panel} ${styles.section}`} disabled={feedback?.pending}>
            <legend><CalendarDays size={20} aria-hidden="true" /> Horario semanal</legend>
            <p className={styles.scheduleHint}>Marca los días de apertura. Si la hora de cierre es anterior, el turno termina al día siguiente.</p>
            {days.map((day, index) => {
              const interval = current.hours[index];
              return (
                <div className={styles.day} key={day} data-open={Boolean(interval)}>
                  <label className={styles.dayToggle}>
                    <input type="checkbox" aria-label={`Abrir el ${day.toLowerCase()}`} checked={Boolean(interval)}
                      onChange={event => setInterval(index, event.target.checked ? { opens: '09:00', closes: '17:00' } : null)} />
                    <span>{day}</span>
                    <span className={styles.dayState} aria-hidden="true">{interval ? 'Abierto' : 'Cerrado'}</span>
                  </label>
                  <label className={surface.field}>Apertura
                    <input type="time" aria-label={`Apertura del ${day.toLowerCase()}`}
                      required={Boolean(interval)} disabled={!interval} value={interval?.opens ?? ''}
                      onChange={event => setInterval(index, { ...interval, opens: event.target.value })} />
                  </label>
                  <label className={surface.field}>Cierre
                    <input type="time" aria-label={`Cierre del ${day.toLowerCase()}`}
                      required={Boolean(interval)} disabled={!interval} value={interval?.closes ?? ''}
                      onChange={event => setInterval(index, { ...interval, closes: event.target.value })} />
                  </label>
                </div>
              );
            })}
          </fieldset>
          <div className={styles.actions}>
            <button type="submit" className={surface.primary}
              aria-disabled={Boolean(feedback?.pending || (result?.configured && !dirty))}>Guardar configuración</button>
            <div className={styles.feedback}>
              <p role="status">{feedback?.pending ? 'Guardando…' : feedback?.text || (dirty ? 'Cambios pendientes de guardar.' : '')}</p>
              <p role="alert">{feedback?.error}</p>
            </div>
          </div>
        </form>
      </main>
    </div>
  );
}
