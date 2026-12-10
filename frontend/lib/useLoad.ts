import { useEffect, useState } from "react";

export type LoadState<T> = { status: "loading" } | { status: "error"; error: unknown } | { status: "loaded"; data: T };

/**
 * Runs `load` (keep it stable, e.g. a module function or useCallback) and tracks
 * its result. `retry` runs it again; `update` changes the loaded data in place.
 * A result that arrives after the component has moved on is ignored.
 */
export function useLoad<T>(load: () => Promise<T>) {
  const [state, setState] = useState<LoadState<T>>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    load().then(
      (data) => !cancelled && setState({ status: "loaded", data }),
      (error: unknown) => !cancelled && setState({ status: "error", error }),
    );
    return () => {
      cancelled = true;
    };
  }, [load, attempt]);

  function retry() {
    setState({ status: "loading" });
    setAttempt((a) => a + 1);
  }

  function update(change: (data: T) => T) {
    setState((s) => (s.status === "loaded" ? { status: "loaded", data: change(s.data) } : s));
  }

  return { state, retry, update };
}
