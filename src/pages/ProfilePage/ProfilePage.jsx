import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Eye, EyeOff, LockKeyhole, SlidersHorizontal, UserRound } from 'lucide-react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { views } from '../../access';
import { useAuth } from '../../context/useAuth';
import { initialsFor, teamRoles } from '../teamIdentity';
import surface from '../AccountSurfaces.module.css';
import styles from './ProfilePage.module.css';

const defaultPreferences = { displayName: '', showEmail: false };

function Feedback({ result }) {
  return (
    <div className={styles.feedback}>
      <p role="status">{result?.success ?? ''}</p>
      <p role="alert">{result?.error ?? ''}</p>
    </div>
  );
}

function PasswordField({ name, label, autoComplete, inputRef, readOnly, help }) {
  const [visible, setVisible] = useState(false);
  const Icon = visible ? EyeOff : Eye;
  const toggleLabel = `${visible ? 'Ocultar' : 'Mostrar'} ${label.toLocaleLowerCase('es')}`;
  return (
    <div className={surface.field}>
      <label htmlFor={name}>{label}</label>
      <div className={styles.password}>
        <input id={name} name={name} type={visible ? 'text' : 'password'} autoComplete={autoComplete}
          ref={inputRef} readOnly={readOnly} aria-describedby={help ? `${name}-help` : undefined} required />
        <button type="button" aria-label={toggleLabel} aria-controls={name} onClick={() => setVisible(value => !value)}>
          <Icon size={18} aria-hidden="true" />
        </button>
      </div>
      {help && <small id={`${name}-help`}>{help}</small>}
    </div>
  );
}

function ProfileForms({ user, loading, savePreferences, changePassword, demo }) {
  const [preferences, setPreferences] = useState(user?.preferences ?? defaultPreferences);
  const [preferencesResult, setPreferencesResult] = useState(null);
  const [passwordResult, setPasswordResult] = useState(null);
  const [pending, setPending] = useState(null);
  const inFlight = useRef(false);
  const currentPasswordInput = useRef(null);

  const submitPreferences = async (event) => {
    event.preventDefault();
    if (inFlight.current) return;
    inFlight.current = true;
    setPending('preferences');
    setPreferencesResult(null);
    try {
      setPreferences(await savePreferences(preferences));
      setPreferencesResult({ success: 'Preferencias guardadas.' });
    } catch (error) {
      setPreferencesResult({ error: error.response?.data?.message || 'No se pudieron guardar las preferencias' });
    } finally {
      inFlight.current = false;
      setPending(null);
    }
  };

  const submitPassword = async (event) => {
    event.preventDefault();
    if (inFlight.current) return;
    const form = event.currentTarget;
    const fields = new FormData(form);
    const currentPassword = fields.get('currentPassword');
    const newPassword = fields.get('newPassword');
    if ([...newPassword].length < 12 || new TextEncoder().encode(newPassword).length > 72) {
      setPasswordResult({ error: 'La contraseña nueva debe tener al menos 12 caracteres y hasta 72 bytes.' });
      form.elements.newPassword.focus();
      return;
    }
    if (newPassword !== fields.get('confirmPassword')) {
      setPasswordResult({ error: 'Las contraseñas nuevas no coinciden.' });
      form.elements.confirmPassword.focus();
      return;
    }

    inFlight.current = true;
    setPending('password');
    setPasswordResult(null);
    try {
      await changePassword({ currentPassword, newPassword });
    } catch (error) {
      setPasswordResult({ error: error.response?.data?.message || 'No se pudo cambiar la contraseña' });
      if (error.response?.data?.code === 'CURRENT_PASSWORD_INVALID') currentPasswordInput.current?.focus();
    } finally {
      inFlight.current = false;
      setPending(null);
    }
  };

  return (
    <div className={styles.forms} inert={loading} data-loading={loading} aria-hidden={loading || undefined}>
      <div className={styles.personal}>
        <section className={`${surface.panel} ${styles.card}`} aria-labelledby="profile-identity">
          <h2 id="profile-identity"><UserRound size={20} aria-hidden="true" /> Información personal</h2>
          <dl className={styles.details}>
            <div><dt>Correo de la cuenta</dt><dd>{user?.email ?? ' '}</dd></div>
            <div><dt>Rol</dt><dd>{teamRoles[user?.role] ?? ' '}</dd></div>
          </dl>
        </section>

        <form className={`${surface.panel} ${styles.card}`} aria-labelledby="profile-preferences" onSubmit={submitPreferences}>
          <h2 id="profile-preferences"><SlidersHorizontal size={20} aria-hidden="true" /> Preferencias</h2>
          <label className={surface.field}>
            Nombre visible
            <input autoComplete="nickname" maxLength={60} value={preferences.displayName}
              placeholder="Opcional" readOnly={pending === 'preferences'}
              onChange={(event) => setPreferences({ ...preferences, displayName: event.target.value })} />
          </label>
          <label className={styles.checkbox}>
            <input type="checkbox" checked={preferences.showEmail} disabled={pending === 'preferences'}
              onChange={(event) => setPreferences({ ...preferences, showEmail: event.target.checked })} />
            Mostrar mi correo en el menú
          </label>
          <button type="submit" className={surface.primary} disabled={Boolean(pending)}>
            {pending === 'preferences' ? 'Guardando…' : 'Guardar preferencias'}
          </button>
          <Feedback result={preferencesResult} />
        </form>
      </div>

      {!demo && <form className={`${surface.panel} ${styles.card}`} aria-labelledby="profile-password" onSubmit={submitPassword}>
        <h2 id="profile-password"><LockKeyhole size={20} aria-hidden="true" /> Seguridad</h2>
        <p className={styles.hint}>El cambio de contraseña cerrará todas tus sesiones.</p>
        <PasswordField name="currentPassword" label="Contraseña actual" autoComplete="current-password"
          inputRef={currentPasswordInput} readOnly={pending === 'password'} />
        <PasswordField name="newPassword" label="Nueva contraseña" autoComplete="new-password"
          readOnly={pending === 'password'} help="Al menos 12 caracteres y hasta 72 bytes." />
        <PasswordField name="confirmPassword" label="Repetir nueva contraseña" autoComplete="new-password"
          readOnly={pending === 'password'} />
        <button type="submit" className={surface.primary} disabled={Boolean(pending)}>
          {pending === 'password' ? 'Cambiando…' : 'Cambiar contraseña'}
        </button>
        <Feedback result={passwordResult} />
      </form>}
    </div>
  );
}

export default function ProfilePage() {
  const { user, loading, sessionError, savePreferences, changePassword, demo, demoId } = useAuth();
  const { state } = useLocation();
  const navigate = useNavigate();
  const returnTo = state?.returnTo;
  const heading = useRef(null);
  useEffect(() => { heading.current?.focus({ preventScroll: true }); }, []);

  if (!loading && !sessionError && !user) return <Navigate to="/login" replace />;
  return (
    <main className={styles.page}>
      <Link to={returnTo ?? views.home.path} className={styles.back} onClick={(event) => {
        if (!returnTo || event.button !== 0 || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
        event.preventDefault();
        navigate(-1);
      }}>
        <ArrowLeft size={18} aria-hidden="true" /> {returnTo ? 'Volver' : 'Volver al inicio'}
      </Link>
      <header className={`${surface.panel} ${styles.identity}`} data-loading={loading} data-role={user?.role}>
        <span className={styles.avatar} aria-hidden="true">{loading ? '' : initialsFor(user?.preferences?.displayName, user?.email)}</span>
        <div>
          <h1 tabIndex={-1} ref={heading}>{views.profile.label}</h1>
          <p className={styles.displayName}>{user?.preferences?.displayName || user?.email || ' '}</p>
          <p className={styles.role}>{teamRoles[user?.role] ?? ' '}</p>
        </div>
      </header>
      {loading && <p className={surface.srOnly} role="status">Cargando perfil…</p>}
      {!user && sessionError && !loading ? (
        <div className={`${surface.panel} ${styles.card}`}>
          <p role="alert">No se pudo cargar tu perfil.</p>
          <button type="button" onClick={() => window.location.reload()}>Reintentar</button>
        </div>
      ) : (
        <ProfileForms key={demoId ? `${demoId}-${user.id}` : user?.id ?? 'loading'} user={user} loading={loading} demo={demo}
          savePreferences={savePreferences} changePassword={changePassword} />
      )}
    </main>
  );
}
