import { useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import axios from '../api/axios';
import { useAuth } from '../context/useAuth';
import { demoLanding, demoRoles } from './fixtures';
import DemoTutorial from './DemoTutorial';
import { useScrolled } from '../components/Sidebar/useScrolled';
import styles from './DemoControls.module.css';

export default function DemoControls() {
  const { demo, demoId, user, startDemo, exitDemo } = useAuth();
  return demo ? <Controls key={demoId} user={user} startDemo={startDemo} exitDemo={exitDemo} /> : null;
}

function Controls({ user, startDemo, exitDemo }) {
  const navigate = useNavigate();
  const [tutorial, setTutorial] = useState(null);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState('');
  const tutorialButton = useRef(null);
  const scrolled = useScrolled();
  const revision = useRef(0);

  function changeProfile(role, path = demoLanding(role)) {
    startDemo(role);
    navigate(path, { replace: true });
  }

  async function beginTutorial() {
    if (starting) return;
    setStarting(true);
    setError('');
    try {
      if (user.role !== 'camarero') changeProfile('camarero');
      const { data } = await axios.get('/tables');
      const table = data.find(table => table.status === 'libre');
      if (!table) {
        setError('El tutorial necesita una mesa libre. Libera una mesa y vuelve a intentarlo.');
        return;
      }
      setTutorial({ table, revision: ++revision.current });
      navigate(`/mesas/${table._id}`);
    } catch {
      setError('No se pudo iniciar el tutorial. Vuelve a intentarlo.');
    } finally {
      setStarting(false);
    }
  }

  return (
    <>
    <aside className={styles.bar} aria-label="Modo demostración" data-demo-controls data-scrolled={scrolled}>
      <span><strong>Maison Granate</strong><small>Demostración · Cobros simulados</small></span>
      <div className={styles.actions}>
        <select aria-label="Perfil de demostración" value={user.role} onChange={(event) => {
          changeProfile(event.target.value);
        }}>
          {Object.entries(demoRoles).map(([role, label]) => <option key={role} value={role}>{label}</option>)}
        </select>
        <button type="button" ref={tutorialButton} disabled={starting} aria-expanded={Boolean(tutorial)}
          onClick={tutorial ? () => setTutorial(null) : beginTutorial}>Tutorial</button>
        <button type="button" onClick={() => {
          if (!window.confirm('¿Reiniciar la demostración y borrar los cambios de esta pestaña?')) return;
          startDemo(user.role, true);
          navigate(demoLanding(user.role), { replace: true });
        }}>Reiniciar demo</button>
        <button type="button" onClick={exitDemo}>Salir</button>
      </div>
    </aside>
    {error && <p className={styles.guide} role="alert">{error}</p>}
    {tutorial && <DemoTutorial key={tutorial.revision} table={tutorial.table} role={user.role}
      changeProfile={changeProfile} onRestart={beginTutorial} onClose={() => {
        setTutorial(null);
        tutorialButton.current?.focus();
      }} />}
    </>
  );
}
