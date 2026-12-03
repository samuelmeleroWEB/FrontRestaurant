import { useEffect, useRef, useState } from 'react';
import { Folder, Pencil, Plus, Trash2 } from 'lucide-react';
import { Link } from 'react-router-dom';
import axios from '../../api/axios';
import Sidebar from '../../components/Sidebar/Sidebar';
import { views } from '../../access';
import styles from './CategoriesPage.module.css';

const endpoint = '/categories';
const failureMessage = (error, fallback) => error.response?.data?.message || fallback;

export default function CategoriesPage() {
  const [categories, setCategories] = useState([]);
  const [load, setLoad] = useState({ loading: true, error: '', attempt: 0 });
  const [editing, setEditing] = useState(null);
  const [name, setName] = useState('');
  const [pending, setPending] = useState(false);
  const [feedback, setFeedback] = useState(null);
  const input = useRef(null);
  const editTrigger = useRef(null);
  const mutation = useRef(false);
  const unavailable = pending || load.loading || Boolean(load.error);

  useEffect(() => {
    const controller = new AbortController();
    axios.get(endpoint, { signal: controller.signal }).then(({ data }) => {
      if (controller.signal.aborted) return;
      setCategories(data);
      setLoad((current) => ({ ...current, loading: false }));
    }).catch((error) => {
      if (controller.signal.aborted) return;
      setLoad((current) => ({
        ...current, loading: false, error: failureMessage(error, 'No se pudieron cargar las categorías'),
      }));
    });
    return () => controller.abort();
  }, [load.attempt]);

  const beginEdit = (category, trigger) => {
    editTrigger.current = trigger;
    setEditing(category);
    setName(category.name);
    setFeedback(null);
    input.current.focus();
  };

  const resetForm = () => {
    setEditing(null);
    setName('');
    (editTrigger.current ?? input.current).focus();
    editTrigger.current = null;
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
    if (!name.trim()) {
      setFeedback({ error: true, message: 'El nombre de la categoría es obligatorio' });
      input.current.focus();
      return;
    }
    void mutate(async () => {
      const payload = { name: name.trim() };
      if (editing) {
        const { data } = await axios.put(`${endpoint}/${editing._id}`, payload);
        setCategories((current) => current.map((category) => category._id === data._id ? data : category));
      } else {
        const { data } = await axios.post(endpoint, payload);
        setCategories((current) => [...current, data]);
      }
      setFeedback({ message: editing ? 'Categoría actualizada' : 'Categoría creada' });
      resetForm();
    }, 'No se pudo guardar la categoría');
  };

  const remove = (category) => {
    if (mutation.current || !window.confirm(`¿Retirar la categoría «${category.name}»?`)) return;
    void mutate(async () => {
      await axios.delete(`${endpoint}/${category._id}`);
      setCategories((current) => current.filter(({ _id }) => _id !== category._id));
      if (editing?._id === category._id) {
        editTrigger.current = null;
        resetForm();
      } else {
        input.current.focus();
      }
      setFeedback({ message: 'Categoría retirada' });
    }, 'No se pudo retirar la categoría');
  };

  return (
    <div className={styles.layout}>
      <Sidebar />
      <main className={styles.main}>
        <header className={styles.header}>
          <h1>Categorías</h1>
          <Link to={views.menu.path}>Ver carta</Link>
        </header>
        <div className={styles.columns}>
        <form className={styles.form} onSubmit={save} aria-busy={pending}>
          <h2>{editing ? 'Editar categoría' : 'Nueva categoría'}</h2>
          <label htmlFor="category-name">Nombre</label>
          <input id="category-name" ref={input} value={name} onChange={(event) => setName(event.target.value)}
            required readOnly={unavailable} placeholder="Nombre de la categoría" />
          <div className={styles.actions}>
            <button type="submit" className={styles.primary} aria-disabled={unavailable}>
              {editing ? 'Guardar cambios' : <><Plus size={17} aria-hidden="true" /> Crear categoría</>}
            </button>
            {editing && <button type="button" aria-disabled={pending} onClick={() => {
              if (!mutation.current) {
                resetForm();
                setFeedback(null);
              }
            }}>Cancelar</button>}
          </div>
          <div className={styles.feedback}>
            {feedback && <p role={feedback.error ? 'alert' : 'status'}>{feedback.message}</p>}
          </div>
        </form>
        <section aria-labelledby="categories-list">
          <h2 id="categories-list">Categorías de la carta</h2>
          {load.loading ? (
            <div role="status" aria-label="Cargando categorías" className={styles.list}>
              {[0, 1].map((slot) => (
                <div className={styles.row} key={slot} aria-hidden="true">
                  <div className={styles.name}><span className={styles.placeholderIcon} /><span className={styles.placeholder} /></div>
                  <div className={styles.actions}>
                    <span className={styles.placeholderAction}>Editar</span>
                    <span className={styles.placeholderAction}>Retirar</span>
                  </div>
                </div>
              ))}
            </div>
          ) : load.error ? (
            <div className={styles.row}>
              <p role="alert">{load.error}</p>
              <button type="button" onClick={() => {
                input.current.focus();
                setLoad(({ attempt }) => ({ loading: true, error: '', attempt: attempt + 1 }));
              }}>Reintentar</button>
            </div>
          ) : categories.length === 0 ? (
            <p className={styles.row} role="status">Todavía no hay categorías.</p>
          ) : (
            <ul className={styles.list}>
              {categories.map((category) => (
                <li className={styles.row} key={category._id} data-editing={editing?._id === category._id}>
                  <div className={styles.name}><Folder size={20} aria-hidden="true" /><strong>{category.name}</strong></div>
                  <div className={styles.actions}>
                    <button type="button" aria-label={`Editar ${category.name}`} aria-disabled={pending}
                      onClick={(event) => {
                        if (!mutation.current) beginEdit(category, event.currentTarget);
                      }}><Pencil size={15} aria-hidden="true" /> Editar</button>
                    <button type="button" className={styles.remove} aria-label={`Retirar ${category.name}`}
                      aria-disabled={pending} onClick={() => remove(category)}><Trash2 size={15} aria-hidden="true" /> Retirar</button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
        </div>
      </main>
    </div>
  );
}
