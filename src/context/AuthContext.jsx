import { useEffect, useRef, useState } from 'react';
import axios, { demoOnly, isInvalidSession } from '../api/axios';
import { demoSession } from '../demo/session';
import { AuthContext } from './useAuth';

export const AuthProvider = ({ children }) => {
  const [session, setSession] = useState(null);
  const [loading, setLoading] = useState(true);
  const [sessionError, setSessionError] = useState(false);
  const [passwordChanged, setPasswordChanged] = useState('');
  const activeSession = useRef(null);

  const updateSession = (next) => {
    activeSession.current = next;
    setSession(next);
  };

  useEffect(() => {
    const controller = new AbortController();
    const requestSessions = new WeakMap();
    let refreshingSession = false;

    // Remove the bearer token used by previous versions of the app.
    try {
      localStorage.removeItem('token');
    } catch {
      // Cookie authentication also works when local storage is unavailable.
    }

    const requestInterceptor = axios.interceptors.request.use((config) => {
      if (demoSession.isolated) {
        config.adapter = demoSession.adapter();
        config.withCredentials = false;
        return config;
      }
      const current = activeSession.current;
      requestSessions.set(config, current);
      if (current && !['get', 'head', 'options'].includes(config.method)) {
        config.headers.set('X-CSRF-Token', current.csrfToken);
      }
      return config;
    }, undefined, { synchronous: true });

    const responseInterceptor = axios.interceptors.response.use(undefined, async (error) => {
      const current = activeSession.current;
      if (current && !current.demo && requestSessions.get(error.config)?.csrfToken === current.csrfToken) {
        if (isInvalidSession(error)) {
          updateSession(null);
        } else if (!refreshingSession && error.response?.status === 403 && error.response.data?.code === 'FORBIDDEN') {
          refreshingSession = true;
          try {
            const { data } = await axios.get('/auth/verify', { signal: controller.signal });
            if (!controller.signal.aborted && activeSession.current === current) updateSession(data);
          } catch {
            // Keep the original authorization error for the caller.
          } finally {
            refreshingSession = false;
          }
        }
      }
      return Promise.reject(error);
    });

    const checkAuth = async () => {
      try {
        const { data } = await axios.get('/auth/verify', { signal: controller.signal });
        if (!controller.signal.aborted && !demoSession.isolated &&
            !activeSession.current && Date.parse(data.expiresAt) > Date.now()) {
          updateSession(data);
        }
      } catch (error) {
        if (!controller.signal.aborted && !demoSession.isolated && !isInvalidSession(error)) setSessionError(true);
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    };
    const restored = demoSession.restore();
    if (restored || demoOnly || demoSession.isolated) {
      updateSession(restored);
      setLoading(false);
    } else {
      void checkAuth();
    }

    return () => {
      controller.abort();
      axios.interceptors.request.eject(requestInterceptor);
      axios.interceptors.response.eject(responseInterceptor);
    };
  }, []);

  useEffect(() => {
    if (!session) return;

    const expiresAt = Date.parse(session.expiresAt);
    const expire = () => {
      if (activeSession.current === session && Date.now() >= expiresAt) {
        if (session.demo) demoSession.remove();
        updateSession(null);
      }
    };
    const timer = window.setTimeout(expire, Math.max(0, expiresAt - Date.now()));
    window.addEventListener('focus', expire);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('focus', expire);
    };
  }, [session]);

  const login = async (email, password) => {
    const { data } = await axios.post('/auth/login', { email, password });
    setPasswordChanged('');
    setSessionError(false);
    updateSession(data);
  };

  const startDemo = (role, reset = false) => {
    updateSession(demoSession.start(role, reset));
    setLoading(false);
    setSessionError(false);
  };

  const exitDemo = () => {
    demoSession.remove();
    window.location.replace('/login');
  };

  const logout = async () => {
    const current = activeSession.current;
    if (current?.demo) {
      exitDemo();
      return;
    }
    try {
      await axios.post('/auth/logout');
    } catch (error) {
      if (!isInvalidSession(error)) throw error;
    }
    if (activeSession.current?.csrfToken === current?.csrfToken) updateSession(null);
  };

  const savePreferences = async (changes) => {
    const current = activeSession.current;
    const { data } = await axios.patch('/auth/profile/preferences', changes);
    const active = activeSession.current;
    if (active === current) {
      updateSession({ ...active, user: { ...active.user, preferences: data.preferences } });
    }
    return data.preferences;
  };

  const changePassword = async (credentials) => {
    const current = activeSession.current;
    const { data } = await axios.post('/auth/profile/password', credentials);
    const active = activeSession.current;
    if (!active || active.csrfToken === current?.csrfToken) {
      setPasswordChanged(data.message);
      updateSession(null);
    }
  };

  return (
    <AuthContext.Provider value={{
      user: session?.user ?? null, login, logout, loading, sessionError, savePreferences, changePassword, passwordChanged,
      demo: Boolean(session?.demo), demoId: session?.demoId, demoIsolated: demoSession.isolated,
      startDemo, exitDemo,
    }}>
      {children}
    </AuthContext.Provider>
  );
};
