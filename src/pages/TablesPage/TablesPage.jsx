import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Pencil, Plus, Trash2 } from 'lucide-react';
import { views } from '../../access';
import axios from '../../api/axios';
import Sidebar from '../../components/Sidebar/Sidebar';
import { usePolling } from '../../utils/usePolling';
import { TableStatus } from './TableVisual';
import { capacityLabel, zoneOf } from './tablePresentation';
import styles from './TablesPage.module.css';

const endpoint = '/tables';
const emptyForm = { number: '', capacity: '', zone: '' };
const failureMessage = (error, fallback) => error.response?.data?.message || fallback;

function TableRecord({ table, loading, pending, beginEdit, remove }) {
  return (
    <li className={`${styles.row} ${loading ? styles.skeleton : ''}`} aria-hidden={loading || undefined}>
      <div className={styles.details}>
        <strong>Mesa {table.number}</strong>
        <p>{capacityLabel(table.capacity)} · {zoneOf(table) || 'Sin zona'}</p>
        <div><TableStatus status={table.status} /></div>
      </div>
      <div className={styles.actions}>
        {loading ? (
          <><span className={styles.placeholderAction}>Editar</span><span className={styles.placeholderAction}>Retirar</span></>
        ) : (
          <>
            <button type="button" aria-label={`Editar mesa ${table.number}`} aria-disabled={pending}
              onClick={(event) => beginEdit(table, event.currentTarget)}><Pencil size={15} aria-hidden="true" />Editar</button>
            <button type="button" className={styles.remove} aria-label={`Retirar mesa ${table.number}`}
              aria-disabled={pending || table.status === 'ocupada'} onClick={() => remove(table)}>
              <Trash2 size={15} aria-hidden="true" />Retirar
            </button>
          </>
        )}
      </div>
    </li>
  );
}

export default function TablesPage() {
  const { data: tables = [], loading, error, refresh, update } = usePolling(endpoint, 'No se pudieron cargar las mesas');
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(emptyForm);
  const [pending, setPending] = useState(false);
  const [feedback, setFeedback] = useState(null);
  const numberInput = useRef(null);
  const editTrigger = useRef(null);
  const mutation = useRef(false);
  const unavailable = pending || loading || Boolean(error);

  const beginEdit = (table, trigger) => {
    if (mutation.current) return;
    editTrigger.current = trigger;
    setEditing(table._id);
    setForm({ number: table.number ?? '', capacity: table.capacity ?? '', zone: table.zone ?? '' });
    setFeedback(null);
    numberInput.current.focus();
  };

  const resetForm = (focusTarget = numberInput.current) => {
    setEditing(null);
    setForm(emptyForm);
    editTrigger.current = null;
    (focusTarget?.isConnected ? focusTarget : numberInput.current).focus();
  };

  const mutate = async (operation, fallback) => {
    if (mutation.current) return;
    mutation.current = true;
    setPending(true);
    setFeedback(null);
    try {
      await operation();
    } catch (error) {
      setFeedback({ error: true, message: failureMessage(error, fallback) });
    } finally {
      mutation.current = false;
      setPending(false);
    }
  };

  const save = (event) => {
    event.preventDefault();
    if (unavailable) return;
    void mutate(async () => {
      const payload = { number: Number(form.number), capacity: Number(form.capacity), zone: form.zone.trim() };
      if (editing) {
        const { data } = await axios.put(`${endpoint}/${editing}`, payload);
        update((current) => (current ?? []).map((table) => table._id === data._id ? data : table));
      } else {
        const { data } = await axios.post(endpoint, payload);
        update((current) => [...(current ?? []), data]);
      }
      setFeedback({ message: editing ? 'Mesa actualizada' : 'Mesa creada' });
      resetForm();
    }, 'No se pudo guardar la mesa');
  };

  const remove = (table) => {
    if (mutation.current || table.status === 'ocupada' || !window.confirm(`¿Retirar la mesa ${table.number}?`)) return;
    void mutate(async () => {
      await axios.delete(`${endpoint}/${table._id}`);
      update((current) => (current ?? []).filter(({ _id }) => _id !== table._id));
      if (editing === table._id) resetForm();
      else numberInput.current.focus();
      setFeedback({ message: 'Mesa retirada' });
    }, 'No se pudo retirar la mesa');
  };

  const field = (name) => ({
    id: `table-${name}`,
    value: form[name],
    readOnly: unavailable,
    onChange: (event) => setForm({ ...form, [name]: event.target.value }),
  });

  return (
    <div className={styles.layout}>
      <Sidebar />
      <main className={`${styles.main} ${styles.admin}`}>
        <header className={styles.adminHeader}>
          <Link className={styles.back} to={views.tables.path}><ArrowLeft size={17} aria-hidden="true" />Volver al panel de mesas</Link>
          <h1>Administrar mesas</h1>
        </header>
        <div className={styles.adminGrid}>
          <div>
            <form className={styles.form} aria-labelledby="table-form-title"
              onSubmit={save} aria-busy={pending}>
              <h2 id="table-form-title">{editing ? 'Editar mesa' : 'Nueva mesa'}</h2>
              <div className={styles.fields}>
                <label htmlFor="table-number">Número
                  <input {...field('number')} ref={numberInput} type="number" min="1" step="any" required />
                </label>
                <label htmlFor="table-capacity">Capacidad
                  <input {...field('capacity')} type="number" min="1" max={Number.MAX_SAFE_INTEGER} step="1" required />
                </label>
                <label className={styles.zoneField} htmlFor="table-zone">Zona (opcional)
                  <input {...field('zone')} maxLength={80} list="existing-table-zones" />
                </label>
                <datalist id="existing-table-zones">
                  {[...new Set(tables.map(zoneOf).filter(Boolean))].map((zone) => <option key={zone} value={zone} />)}
                </datalist>
              </div>
              <div className={styles.actions}>
                <button type="submit" className={styles.primary} aria-disabled={unavailable}>
                  {editing ? <Pencil size={16} aria-hidden="true" /> : <Plus size={17} aria-hidden="true" />}
                  {editing ? 'Guardar cambios' : 'Crear mesa'}
                </button>
                {editing && <button type="button" aria-disabled={pending} onClick={() => {
                  if (!mutation.current) {
                    resetForm(editTrigger.current);
                    setFeedback(null);
                  }
                }}>Cancelar</button>}
              </div>
            </form>
            <div className={styles.feedback}>
              {feedback && <p role={feedback.error ? 'alert' : 'status'}>{feedback.message}</p>}
            </div>
          </div>
          <section aria-labelledby="tables-list">
            <h2 id="tables-list">Mesas registradas</h2>
            {loading && <p role="status" className={styles.srOnly}>Cargando mesas…</p>}
            {error ? (
              <div className={styles.row}>
                <p role="alert">{error}</p>
                <button type="button" onClick={() => { numberInput.current.focus(); refresh(); }}>Reintentar</button>
              </div>
            ) : !loading && tables.length === 0 ? (
              <p className="empty-state" role="status">Todavía no hay mesas.</p>
            ) : (
              <ul className={styles.list} aria-busy={loading}>
                {loading ? [1, 2, 3, 4].map(number =>
                  <TableRecord key={number} table={{ number, capacity: 4 }} loading />)
                  : tables.toSorted((a, b) => a.number - b.number).map((table) =>
                    <TableRecord key={table._id} table={table} pending={pending} beginEdit={beginEdit} remove={remove} />)}
              </ul>
            )}
          </section>
        </div>
      </main>
    </div>
  );
}
