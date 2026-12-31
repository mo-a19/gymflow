import { useCallback, useEffect, useRef, useState } from 'react';

/** Loads something and keeps it fresh when the person comes back to the tab. */
export function useLive<T>(load: () => Promise<T>) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState('');
  const last = useRef(0);
  const run = useRef(load);
  run.current = load;
  const reload = useCallback(async () => {
    last.current = Date.now();
    try {
      const fresh = await run.current();
      setData(fresh);
      setError('');
      return fresh;
    } catch (e) {
      setError((e as Error).message);
      return null;
    }
  }, []);
  useEffect(() => {
    reload();
    const show = () => document.visibilityState === 'visible' && Date.now() - last.current > 15_000 && void reload();
    window.addEventListener('focus', show);
    document.addEventListener('visibilitychange', show);
    return () => {
      window.removeEventListener('focus', show);
      document.removeEventListener('visibilitychange', show);
    };
  }, [reload]);
  return { data, error, reload };
}
