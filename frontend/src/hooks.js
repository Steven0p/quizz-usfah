import { useCallback, useEffect, useState } from 'react';

/** Chaje done; `reload` pou rafrechi. */
export function useLoad(fn, deps = []) {
  const [state, setState] = useState({ data: null, error: null });
  const [version, setVersion] = useState(0);
  useEffect(() => {
    let live = true;
    fn().then(
      (data) => live && setState({ data, error: null }),
      (error) => live && setState({ data: null, error }),
    );
    return () => { live = false; };
  }, [...deps, version]);
  return { ...state, reload: useCallback(() => setVersion((v) => v + 1), []) };
}

/** Kouri yon aksyon (soumèt fòm, bouton) ak eta okipe/erè. */
export function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const run = useCallback(async (fn) => {
    setBusy(true);
    setError(null);
    try { return await fn(); } catch (e) { setError(e); } finally { setBusy(false); }
  }, []);
  return { busy, error, run };
}
