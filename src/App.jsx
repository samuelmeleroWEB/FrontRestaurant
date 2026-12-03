import { createElement, useEffect, useRef } from 'react';
import { BrowserRouter, Routes, Route, Navigate, useLocation, useNavigationType } from 'react-router-dom';
import { useAuth } from './context/useAuth';
import LoginPage from './pages/LoginPage';
import HomePage from './pages/HomePage/HomePage';
import ReadyOrdersPage from './pages/HomePage/ReadyOrdersPage';
import KitchenPage from './pages/KitchenPage/KitchenPage';
import MenuPage from './pages/MenuPage/MenuPage'; 
import Sidebar from './components/Sidebar/Sidebar';
import ReadyOrdersProvider from './components/Sidebar/ReadyOrdersProvider';
import CategoriesPage from './pages/CategoriesPage/CategoriesPage';
import TablesPage from './pages/TablesPage/TablesPage';
import SalesPage from './pages/SalesPage/SalesPage';
import EmployeesPage from './pages/EmployeesPage/EmployeesPage';
import ProfilePage from './pages/ProfilePage/ProfilePage';
import RestaurantSettingsPage from './pages/RestaurantSettingsPage/RestaurantSettingsPage';
import TablePanel from './pages/TablesPage/TablePanel';
import { can, views } from './access';
import DemoControls from './demo/DemoControls';

const ProtectedRoute = ({ permission, Page }) => {
  const { user, loading, demoId } = useAuth();
  const { pathname, search, hash } = useLocation();
  if (loading) return <p role="status">Cargando sesión…</p>;
  if (!user) return <Navigate to="/login" replace state={{ returnTo: { pathname, search, hash } }} />;
  if (!can(user, permission)) {
    return (
      <div className="access-denied">
        <Sidebar />
        <main>
          <h1>Acceso denegado</h1>
          <p role="alert">No tienes permiso para realizar esta operación</p>
        </main>
      </div>
    );
  }
  return createElement(Page, { key: demoId ? `${demoId}-${user.role}` : user.role });
};

function RouteFocus() {
  const { pathname } = useLocation();
  const navigationType = useNavigationType();
  const previous = useRef(pathname);

  useEffect(() => {
    const from = previous.current;
    previous.current = pathname;
    if (from === pathname) return;

    let menuFrame;
    const frame = requestAnimationFrame(() => {
      if (document.querySelector('main[data-table-workspace]')) return;
      const returnLink = navigationType === 'POP' && [views.profile.path, views.ready.path].includes(from)
        ? document.querySelector(`aside a[href="${from}"]`) : null;
      const target = returnLink ||
        document.querySelector('#login-email') || document.querySelector('main h1');
      if (!target) return;
      if (target.matches('h1')) target.setAttribute('tabindex', '-1');
      const menu = target.closest('aside')?.querySelector('button[aria-controls][aria-expanded="false"]');
      if (returnLink && !returnLink.getClientRects().length && menu?.getClientRects().length) {
        menu.click();
        menuFrame = requestAnimationFrame(() => target.focus());
      } else {
        target.focus();
      }
    });
    return () => {
      cancelAnimationFrame(frame);
      if (menuFrame) cancelAnimationFrame(menuFrame);
    };
  }, [pathname, navigationType]);

  return null;
}

function App() {
  return (
    <BrowserRouter>
      <RouteFocus />
      <DemoControls />
      <ReadyOrdersProvider>
      <Routes>
        {/* Rutas Públicas */}
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<Navigate to="/login" replace />} />
        <Route path={views.profile.path} element={<ProfilePage />} />
        
        {/* Rutas Protegidas */}
        <Route 
          path={views.home.path}
          element={<ProtectedRoute permission={views.home.permission} Page={HomePage} />}
        />
        <Route path={views.ready.path}
          element={<ProtectedRoute permission={views.ready.permission} Page={ReadyOrdersPage} />} />

        <Route
          path={views.kitchen.path}
          element={<ProtectedRoute permission={views.kitchen.permission} Page={KitchenPage} />}
        />
        <Route 
          path={views.menu.path}
          element={<ProtectedRoute permission={views.menu.permission} Page={MenuPage} />}
        />

        <Route
          path={views.categories.path}
          element={<ProtectedRoute permission={views.categories.permission} Page={CategoriesPage} />}
        />

        <Route
          path={`${views.tables.path}/:id?`}
          element={<ProtectedRoute permission={views.tables.permission} Page={TablePanel} />}
        />
        <Route
          path={views.tableAdmin.path}
          element={<ProtectedRoute permission={views.tableAdmin.permission} Page={TablesPage} />}
        />
        <Route
          path={views.sales.path}
          element={<ProtectedRoute permission={views.sales.permission} Page={SalesPage} />}
        />
        <Route
          path={views.employees.path}
          element={<ProtectedRoute permission={views.employees.permission} Page={EmployeesPage} />}
        />
        <Route
          path={views.restaurantSettings.path}
          element={<ProtectedRoute permission={views.restaurantSettings.permission} Page={RestaurantSettingsPage} />}
        />

        {/* Redirección por defecto */}
        <Route path="*" element={<Navigate to={views.home.path} replace />} />
      </Routes>
      </ReadyOrdersProvider>
    </BrowserRouter>
  );
}

export default App;
