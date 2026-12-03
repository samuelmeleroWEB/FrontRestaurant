import { useEffect, useRef, useState } from 'react';
import { teamRoles } from '../teamIdentity';
import surface from '../AccountSurfaces.module.css';
import styles from './EmployeesPage.module.css';

const roleOptions = Object.entries(teamRoles).map(([role, label]) => (
  <option key={role} value={role}>{label}</option>
));

export default function EmployeeEditor({ employee, onSave, onClose }) {
  const dialog = useRef(null);
  const reviewTitle = useRef(null);
  const pending = useRef(false);
  const [role, setRole] = useState(employee?.role ?? (employee ? '' : 'camarero'));
  const [active, setActive] = useState(employee?.isActive ?? true);
  const [review, setReview] = useState(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const changed = Boolean(employee && (role !== (employee.role ?? '') || active !== employee.isActive));

  useEffect(() => { dialog.current.showModal(); }, []);
  useEffect(() => {
    if (review) reviewTitle.current.focus();
  }, [review]);

  function close() {
    dialog.current.close();
    onClose();
  }

  async function save(changes) {
    if (pending.current) return;
    pending.current = true;
    setSaving(true);
    setError('');
    try {
      await onSave(changes);
      if (dialog.current) close();
    } catch (error) {
      setError(error.response?.data?.message || (employee ?
        'No se pudo actualizar el empleado.' : 'No se pudo crear el empleado.'));
    } finally {
      pending.current = false;
      setSaving(false);
    }
  }

  function submit(event) {
    event.preventDefault();
    if (employee) {
      if (!changed) return;
      const changes = {};
      if (role !== (employee.role ?? '')) changes.role = role;
      if (active !== employee.isActive) changes.isActive = active;
      setError('');
      setReview(changes);
      return;
    }
    const form = event.currentTarget;
    const credentials = Object.fromEntries(new FormData(form));
    if ([...credentials.password].length < 12 || new TextEncoder().encode(credentials.password).length > 72) {
      setError('Usa al menos 12 caracteres y hasta 72 bytes.');
      form.elements.password.focus();
      return;
    }
    void save(credentials);
  }

  return (
    <dialog ref={dialog} className={styles.dialog} aria-labelledby="employee-editor-title"
      onCancel={event => {
        event.preventDefault();
        if (!pending.current) close();
      }}>
      <h2 id="employee-editor-title" tabIndex={review ? -1 : undefined} ref={reviewTitle}>
        {review ? 'Confirmar cambios' : employee ? 'Editar empleado' : 'Alta de empleado'}
      </h2>
      {employee && <p className={styles.dialogEmail}>{employee.email}</p>}
      <form className={styles.editor} hidden={Boolean(review)} onSubmit={submit}>
        <fieldset disabled={saving}>
          {!employee && <>
            <label className={surface.field}>Correo electrónico
              <input name="email" type="email" autoComplete="off" maxLength={254} required />
            </label>
            <label className={surface.field}>Contraseña inicial
              <input name="password" type="password" autoComplete="new-password" minLength={12}
                maxLength={72} aria-describedby="employee-password-help" required />
              <small id="employee-password-help">Al menos 12 caracteres y hasta 72 bytes.</small>
            </label>
          </>}
          <label className={surface.field}>Rol
            <select name="role" value={role} onChange={event => setRole(event.target.value)}>
              {employee && !Object.hasOwn(teamRoles, employee.role) &&
                <option value={employee.role ?? ''} disabled>Sin rol válido</option>}
              {roleOptions}
            </select>
          </label>
          {employee && <label className={surface.field}>Estado
            <select name="state" value={String(active)} onChange={event => setActive(event.target.value === 'true')}>
              <option value="true">Activo</option>
              <option value="false">Inactivo</option>
            </select>
          </label>}
        </fieldset>
        <div className={styles.actions}>
          <button type="button" disabled={saving} onClick={close}>Cancelar</button>
          <button type="submit" className={surface.primary} disabled={saving || Boolean(employee && !changed)}>
            {saving ? 'Creando…' : employee ? 'Revisar cambios' : 'Crear empleado'}
          </button>
        </div>
      </form>
      {review && <div className={styles.editor}>
        <ul className={styles.changes}>
          {review.role && <li>Nuevo rol: <strong>{teamRoles[review.role]}</strong></li>}
          {Object.hasOwn(review, 'isActive') && <li>Nuevo estado: <strong>{review.isActive ? 'Activo' : 'Inactivo'}</strong></li>}
        </ul>
        <p>Se cerrarán las sesiones de esta cuenta al guardar.</p>
        <div className={styles.actions}>
          <button type="button" disabled={saving} onClick={event => {
            const field = event.currentTarget.closest('dialog').querySelector('select');
            setReview(null);
            setError('');
            requestAnimationFrame(() => field.focus());
          }}>Volver a editar</button>
          <button type="button" className={review.isActive === false ? surface.danger : surface.primary}
            aria-disabled={saving} onClick={() => void save(review)}>
            {saving ? 'Guardando…' : review.isActive === false ? 'Desactivar empleado' : 'Confirmar cambios'}
          </button>
        </div>
      </div>}
      {error && <p className={styles.error} role="alert">{error}</p>}
    </dialog>
  );
}
