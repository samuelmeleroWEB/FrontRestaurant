import { useRef, useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { ArrowRight, Eye, EyeOff } from 'lucide-react';
import { useAuth } from '../context/useAuth';
import { demoOnly } from '../api/axios';
import { demoLanding, demoRoles } from '../demo/fixtures';
import styles from './LoginPage.module.css';

export default function LoginPage() {
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const pending = useRef(false);
  const { user, login, demo, demoIsolated, startDemo, exitDemo, passwordChanged } = useAuth();
  const navigate = useNavigate();
  const { state } = useLocation();

  if (demo) return <Navigate to={demoLanding(user.role)} replace />;

  function explore(role) {
    if (pending.current) return;
    startDemo(role);
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (pending.current) return;
    pending.current = true;
    const fields = new FormData(event.currentTarget);
    setSubmitting(true);
    setError('');
    try {
      await login(fields.get('email'), fields.get('password'));
      navigate(state?.returnTo ?? '/', { replace: true });
    } catch (failure) {
      setError(failure.response?.data?.message || 'No se pudo iniciar sesión');
    } finally {
      pending.current = false;
      setSubmitting(false);
    }
  }

  return (
    <main className={styles.page}>
      <div className={styles.access}>
        <header className={styles.brand}>
          <img src="/brand-mark.svg" width="50" height="50" alt="" />
          <p>Restaurant<span>Manager</span></p>
        </header>
        <div className={styles.formPanel}>
          <h1>{demoOnly || demoIsolated ? 'Maison Granate' : 'Iniciar sesión'}</h1>
          {!demoOnly && !demoIsolated && <>
          <p className={styles.intro}>Accede al espacio de trabajo de tu restaurante.</p>
          {passwordChanged && <p className={styles.success} role="status">{passwordChanged}</p>}
          <p className={styles.error} role="alert">{error}</p>
          <form onSubmit={handleSubmit} className={styles.form} aria-busy={submitting}>
            <label htmlFor="login-email">Correo electrónico</label>
            <input id="login-email" name="email" type="email" autoComplete="username" required />
            <label htmlFor="login-password">Contraseña</label>
            <div className={styles.password}>
              <input id="login-password" name="password" type={showPassword ? 'text' : 'password'}
                autoComplete="current-password" required />
              <button type="button" className={styles.toggle}
                aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                onClick={() => setShowPassword(current => !current)}>
                {showPassword ? <EyeOff size={19} aria-hidden="true" /> : <Eye size={19} aria-hidden="true" />}
              </button>
            </div>
            <button type="submit" className={styles.submit} disabled={submitting}>
              {submitting ? 'Iniciando sesión…' : 'Entrar'}
              <ArrowRight size={19} aria-hidden="true" />
            </button>
          </form>
          <span className={styles.srOnly} role="status">{submitting ? 'Iniciando sesión…' : ''}</span>
          </>}
          <section aria-label="Demostración interactiva" className={styles.demo}>
            {!demoOnly && !demoIsolated && <h2>Explora Maison Granate</h2>}
            <p>Gestiona el servicio del bistró con datos ficticios. Elige un perfil para empezar sin registrarte.</p>
            <div className={styles.demoChoices}>
              {Object.entries(demoRoles).map(([role, label]) => (
                <button key={role} type="button" disabled={submitting} onClick={() => explore(role)}>
                  Explorar como {label.toLocaleLowerCase('es')}
                </button>
              ))}
            </div>
            {demoIsolated && !demoOnly && <button type="button" onClick={exitDemo}>Volver al inicio de sesión</button>}
          </section>
        </div>
      </div>
      <figure className={styles.editorial}>
        <img src="/bistro-interior.webp" alt="" width="1500" height="1000" fetchPriority="high" />
        <figcaption>Sala, cocina y gestión</figcaption>
      </figure>
    </main>
  );
}
