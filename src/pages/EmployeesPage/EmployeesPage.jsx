import { createElement, useEffect, useRef, useState } from 'react';
import { ChefHat, Search, ShieldCheck, UserPlus, Users, Utensils } from 'lucide-react';
import Sidebar from '../../components/Sidebar/Sidebar';
import api from '../../api/axios';
import { useAuth } from '../../context/useAuth';
import { initialsFor, teamRoles } from '../teamIdentity';
import surface from '../AccountSurfaces.module.css';
import EmployeeEditor from './EmployeeEditor';
import styles from './EmployeesPage.module.css';

const endpoint = '/auth/employees';
const groups = [
  ['active', 'Activos', Users], ['admin', teamRoles.admin, ShieldCheck],
  ['camarero', teamRoles.camarero, Utensils], ['cocina', teamRoles.cocina, ChefHat],
];

function EmployeeRow({ employee, name, onEdit }) {
  return (
    <li className={styles.row} data-role={employee?.role ?? 'unknown'}>
      <div className={styles.identity}>
        <span className={styles.avatar} aria-hidden="true">{employee ? initialsFor(name, employee.email) : ''}</span>
        <div className={styles.identityText}>
          <strong className={styles.email} title={name || employee?.email}>{name || employee?.email || ''}</strong>
          {name && <small className={styles.email} title={employee.email}>{employee.email}</small>}
        </div>
      </div>
      <span className={styles.role}>{employee ? (teamRoles[employee.role] ?? 'Sin rol válido') : ''}</span>
      <span className={styles.state} data-active={employee?.isActive}>
        {employee ? (employee.isActive ? 'Activo' : 'Inactivo') : ''}
      </span>
      {employee && onEdit ? (
        <button type="button" className={styles.edit} aria-label={`Editar a ${employee.email}`}
          onClick={event => onEdit(employee, event)}>Editar</button>
      ) : <span className={styles.edit} />}
    </li>
  );
}

export default function EmployeesPage() {
  const { user, demo } = useAuth();
  const heading = useRef(null);
  const trigger = useRef(null);
  const [request, setRequest] = useState(0);
  const [result, setResult] = useState(null);
  const [editor, setEditor] = useState(null);
  const [notice, setNotice] = useState('');
  const [query, setQuery] = useState('');
  const [role, setRole] = useState('');
  const [status, setStatus] = useState('');
  const loading = result?.request !== request;
  const employees = result?.employees ?? [];
  const visible = employees.filter(employee =>
    [employee.email, employee.preferences?.displayName, employee.id === user.id ? user.preferences?.displayName : ''].some(value =>
      value?.toLocaleLowerCase('es').includes(query.trim().toLocaleLowerCase('es'))) &&
    (!role || employee.role === role) && (!status || String(employee.isActive) === status));

  useEffect(() => { heading.current.focus(); }, []);

  useEffect(() => {
    const controller = new AbortController();
    api.get(endpoint, { signal: controller.signal }).then(({ data }) => {
      if (!controller.signal.aborted) setResult({ request, employees: data.employees });
    }).catch(error => {
      if (!controller.signal.aborted) setResult({
        request, error: error.response?.data?.message || 'No se pudieron cargar los empleados.',
      });
    });
    return () => controller.abort();
  }, [request]);

  function openEditor(employee, event) {
    trigger.current = event.currentTarget;
    setNotice('');
    setEditor({ employee });
  }

  async function save(changes) {
    const id = editor.employee?.id;
    const { data } = id ? await api.patch(`${endpoint}/${id}`, changes) : await api.post(endpoint, changes);
    setResult(current => ({
      ...current,
      employees: id ? current.employees.map(employee => employee.id === id ? data.employee : employee) :
        [...current.employees, data.employee].sort((a, b) => a.email.localeCompare(b.email)),
    }));
    setNotice(id ? 'Cambios guardados.' : 'Empleado creado.');
    if (id === user.id) void api.get('/auth/verify').catch(() => {});
  }

  function closeEditor() {
    setEditor(null);
    const opener = trigger.current;
    requestAnimationFrame(() => {
      const target = opener?.isConnected ? opener : heading.current;
      target?.focus({ preventScroll: true });
    });
  }

  return (
    <div className={surface.layout}>
      <Sidebar />
      <main className={surface.main}>
        <header className={`${surface.header} ${styles.header}`}>
          <div>
            <h1 ref={heading} tabIndex={-1}>Empleados</h1>
            <p>{demo ? 'Consulta el equipo ficticio y sus roles.' : 'Gestiona las cuentas y los permisos del equipo.'}</p>
          </div>
          {!demo && <button type="button" className={`${surface.primary} ${styles.add}`}
            disabled={loading || Boolean(result.error)} onClick={event => openEditor(null, event)}>
            <UserPlus size={18} aria-hidden="true" /> Alta de empleado
          </button>}
        </header>
        {loading && <p className={surface.srOnly} role="status">Cargando empleados…</p>}
        {!loading && result.error ? (
          <section className={`${surface.panel} ${styles.feedback}`}>
            <p role="alert">{result.error}</p>
            <button type="button" onClick={() => {
              heading.current.focus();
              setRequest(current => current + 1);
            }}>Reintentar</button>
          </section>
        ) : (
          <div aria-busy={loading} data-skeleton={loading || undefined}>
            <dl className={styles.stats} aria-hidden={loading || undefined}>
              {groups.map(([key, label, Icon]) => (
                <div key={key} className={surface.panel} data-role={key}>
                  <span className={styles.statIcon} aria-hidden="true">{createElement(Icon, { size: 20 })}</span>
                  <dt>{label}</dt>
                  <dd>{loading ? '0' : employees.filter(employee =>
                    key === 'active' ? employee.isActive : employee.role === key).length}</dd>
                </div>
              ))}
            </dl>
            <section className={`${surface.panel} ${styles.directory}`} aria-labelledby="employee-list">
              <div className={styles.directoryHeader}>
                <h2 id="employee-list">Directorio del equipo</h2>
                <div className={styles.statusLine} role="status">
                  {!loading && (notice || `${visible.length} de ${employees.length} empleados`)}
                </div>
                <div className={styles.filters} inert={loading}>
                  <label className={surface.field}>Buscar por nombre o correo
                    <span className={styles.search}>
                      <Search aria-hidden="true" size={18} />
                      <input type="search" value={query} placeholder="Buscar empleado"
                        onChange={event => { setNotice(''); setQuery(event.target.value); }} />
                    </span>
                  </label>
                  <label className={surface.field}>Rol
                    <select value={role} onChange={event => { setNotice(''); setRole(event.target.value); }}>
                      <option value="">Todos los roles</option>
                      {Object.entries(teamRoles).map(([value, name]) => <option key={value} value={value}>{name}</option>)}
                    </select>
                  </label>
                  <label className={surface.field}>Estado
                    <select value={status} onChange={event => { setNotice(''); setStatus(event.target.value); }}>
                      <option value="">Todos los estados</option>
                      <option value="true">Activo</option><option value="false">Inactivo</option>
                    </select>
                  </label>
                </div>
              </div>
              {loading || visible.length > 0 ? (
                <ul className={styles.list} aria-hidden={loading || undefined}>
                  {loading ? groups.slice(1).map(([key]) => <EmployeeRow key={key} />) :
                    visible.map(employee => <EmployeeRow key={employee.id} employee={employee}
                      name={employee.id === user.id ? user.preferences?.displayName : employee.preferences?.displayName}
                      onEdit={demo ? undefined : openEditor} />)}
                </ul>
              ) : <p className={`empty-state ${styles.empty}`}>
                {employees.length ? 'Ningún empleado coincide con los filtros.' : 'Todavía no hay empleados.'}
              </p>}
            </section>
          </div>
        )}
        {editor && <EmployeeEditor employee={editor.employee} onSave={save} onClose={closeEditor} />}
      </main>
    </div>
  );
}
