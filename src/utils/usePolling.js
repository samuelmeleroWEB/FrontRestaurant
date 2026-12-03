import { useCallback, useEffect, useEffectEvent, useRef, useState } from 'react';
import axios from '../api/axios';

export const pollInterval = 10_000;

const fetchResource = (path, options) => axios.get(path, options);

export function usePolling(path, errorMessage, { onData, periodic = true, fetchData = fetchResource } = {}) {
  const [result, setResult] = useState(null);
  const controls = useRef(null);
  const receive = useEffectEvent((data) => onData?.(data));
  const refresh = useCallback((invalidate = false) => controls.current?.(invalidate === true), []);
  const update = (change) => {
    refresh(true);
    setResult(current => {
      if (current?.path !== path) return current;
      const data = typeof change === 'function' ? change(current.data) : change;
      return { ...current, data, error: null, now: Date.now() };
    });
  };

  useEffect(() => {
    let active = true;
    let request;
    let timer;
    let queued = false;
    const visible = () => !periodic || (!document.hidden && navigator.onLine);
    const load = (invalidate = false) => {
      window.clearTimeout(timer);
      if (!active || !visible()) return;
      if (request) {
        // A mutation or resume can make the current snapshot obsolete.
        if (invalidate) {
          queued = true;
        }
        return;
      }

      queued = false;
      request = new AbortController();
      const { signal } = request;
      fetchData(path, { signal, timeout: pollInterval }).then(({ data }) => {
        if (signal.aborted || queued || !visible()) return;
        receive(data);
        setResult({ path, data, now: Date.now() });
      }).catch((failure) => {
        if (signal.aborted || queued || !visible()) return;
        const error = failure.response?.data?.message || errorMessage;
        setResult(current => current?.path === path && failure.response?.status !== 404
          ? { ...current, error }
          : { path, error });
      }).finally(() => {
        request = null;
        if (!active || !visible()) return;
        if (queued) load();
        else if (periodic) timer = window.setTimeout(load, pollInterval);
      });
    };

    const handleAvailability = () => {
      if (visible()) load(true);
      else {
        window.clearTimeout(timer);
        if (request) queued = true;
      }
    };

    controls.current = load;
    // Let the first effect cleanup in React Strict Mode run before issuing a GET.
    queueMicrotask(load);
    if (periodic) {
      document.addEventListener('visibilitychange', handleAvailability);
      window.addEventListener('online', handleAvailability);
      window.addEventListener('offline', handleAvailability);
    }
    return () => {
      active = false;
      controls.current = null;
      request?.abort();
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', handleAvailability);
      window.removeEventListener('online', handleAvailability);
      window.removeEventListener('offline', handleAvailability);
    };
  }, [path, errorMessage, periodic, fetchData]);

  const current = result?.path === path ? result : null;
  return { ...current, loading: !current, refresh, update };
}
