import { useId, useLayoutEffect, useRef, useState } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  Armchair, BellRing, ChefHat, House, LogOut, Menu, ReceiptText, Settings,
  Tags, UserRound, UsersRound, UtensilsCrossed, X,
} from 'lucide-react';
import styles from './Sidebar.module.css';
import LogoutDialog from './LogoutDialog';
import { useScrolled } from './useScrolled';
import { useAuth } from '../../context/useAuth';
import { useReadyOrders } from '../../context/useReadyOrders';
import { can, views } from '../../access';

const groups = [
  { title: 'Operación', items: [
    { ...views.home, Icon: House },
    { ...views.tables, Icon: Armchair },
    { ...views.kitchen, Icon: ChefHat },
    { ...views.menu, Icon: UtensilsCrossed },
  ] },
  { title: 'Gestión', items: [{ ...views.sales, Icon: ReceiptText }] },
  { title: 'Administración', items: [
    { ...views.categories, Icon: Tags },
    { ...views.tableAdmin, Icon: Armchair },
    { ...views.employees, Icon: UsersRound },
    { ...views.restaurantSettings, Icon: Settings },
  ] },
];

const roleLabels = { admin: 'Administración', camarero: 'Camarero', cocina: 'Cocina' };

export default function Sidebar() {
  const { user, logout, demo } = useAuth();
  const { pathname, search, hash } = useLocation();
  const navigate = useNavigate();
  const ready = useReadyOrders();
  const readyCount = ready?.data?.orders.length;
  const closingSession = useRef(false);
  const menuButton = useRef(null);
  const sidebar = useRef(null);
  const logoutDialog = useRef(null);
  const menuId = useId();
  const profileId = useId();
  const [expanded, setExpanded] = useState(false);
  const scrolled = useScrolled();
  const priority = [views.home, views.tables, views.kitchen,
    can(user, views.sales.permission) ? views.sales : views.menu].map(({ path }) => path);

  useLayoutEffect(() => {
    if (!demo) return;
    const bar = document.querySelector('[data-demo-controls]');
    if (!bar) return;
    const navigation = sidebar.current;
    function updateOffset() {
      navigation.style.setProperty('--navigation-top', `${bar.getBoundingClientRect().height}px`);
    }
    const observer = new ResizeObserver(updateOffset);
    updateOffset();
    observer.observe(bar);
    return () => {
      observer.disconnect();
      navigation.style.removeProperty('--navigation-top');
    };
  }, [demo]);

  function closeMenu() {
    setExpanded(false);
  }

  async function handleLogout() {
    if (closingSession.current) return;
    closingSession.current = true;
    try {
      await logout();
      navigate('/login', { replace: true });
    } catch (error) {
      window.alert(error.response?.data?.message || 'No se pudo cerrar sesión');
    } finally {
      closingSession.current = false;
    }
  }

  return (
    <>
    <aside ref={sidebar} className={styles.sidebar} data-expanded={expanded} data-scrolled={scrolled} onKeyDown={event => {
      if (event.key === 'Escape' && expanded && menuButton.current?.getClientRects().length) {
        closeMenu();
        menuButton.current.focus();
      }
    }}>
      <button type="button" className={styles.skip} onClick={() => {
        const heading = document.querySelector('main h1');
        heading?.setAttribute('tabindex', '-1');
        heading?.focus();
      }}>Ir al contenido</button>
      <div className={styles.logoSection}>
        <img src="/brand-mark.svg" width="44" height="44" alt="" />
        <p className={styles.logoText}>Restaurant<span>Manager</span></p>
      </div>
      {ready && <NavLink to={views.ready.path} className={styles.ready} end onClick={closeMenu}
        aria-label={`${views.ready.label}, ${ready.error ? 'sin actualizar' :
          ready.loading ? 'cargando' : `${readyCount} pedidos`}`}>
        <BellRing size={18} aria-hidden="true" />
        <span className={styles.readyLabel}>{views.ready.label}</span>
        <span className={styles.readyCount} aria-hidden="true">
          {ready.error ? '!' : ready.loading ? '…' : readyCount}
        </span>
      </NavLink>}
      <button type="button" ref={menuButton} className={styles.menuToggle}
        aria-label={expanded ? 'Cerrar menú' : 'Abrir menú'} aria-expanded={expanded}
        aria-controls={`${menuId} ${profileId}`}
        onClick={() => setExpanded(current => !current)}>
        {expanded ? <X size={21} aria-hidden="true" /> : <Menu size={21} aria-hidden="true" />}
      </button>

      <nav className={styles.nav} id={menuId} aria-label="Navegación principal">
        {groups.map(({ title, items }) => {
          const links = items.filter(({ permission }) => can(user, permission));
          if (!links.length) return null;
          return (
            <div className={styles.group} key={title}>
              <p>{title}</p>
              <ul>
                {links.map(item => {
                  const { path, label, Icon } = item;
                  return <li key={path} data-priority={priority.includes(path)}>
                    <NavLink to={path} end={path !== views.tables.path || pathname === views.tableAdmin.path}
                      className={styles.navLink} onClick={closeMenu}>
                      <Icon size={18} strokeWidth={1.7} aria-hidden="true" />
                      <span>{label}</span>
                    </NavLink>
                  </li>;
                })}
              </ul>
            </div>
          );
        })}
      </nav>

      <div className={styles.userProfile} id={profileId}>
        <NavLink to={views.profile.path} state={{ returnTo: { pathname, search, hash } }}
          className={styles.profile} aria-label={views.profile.label} end>
          <UserRound className={styles.avatar} aria-hidden="true" />
          <div className={styles.userInfo}>
            <p className={styles.userName}>{user?.preferences?.displayName || views.profile.label}</p>
            {user?.preferences?.showEmail && <p className={styles.userEmail}>{user.email}</p>}
            <p className={styles.userRole}>{roleLabels[user?.role] ?? user?.role}</p>
          </div>
        </NavLink>
        <button type="button" onClick={event => {
          if (!closingSession.current) logoutDialog.current.open(event.currentTarget);
        }} className={styles.logoutBtn} aria-label="Cerrar sesión" aria-haspopup="dialog">
          <LogOut size={18} aria-hidden="true" />
        </button>
      </div>
    </aside>
    <LogoutDialog ref={logoutDialog} demo={demo} onConfirm={handleLogout} />
    </>
  );
}
