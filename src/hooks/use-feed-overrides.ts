import { useCallback, useState } from 'react';

type Override<T> = { value: T; revision: number };

/** Keep pending writes and responses from writes that completed during or after a refresh. */
export function useFeedOverrides<T>({ refreshRevision, requestRevision }: {
  refreshRevision: number;
  requestRevision: () => number;
}) {
  const [snapshot, setSnapshot] = useState(() => ({
    refreshRevision,
    entries: new Map<string, Override<T>>(),
  }));

  if (snapshot.refreshRevision !== refreshRevision) {
    const active = [...snapshot.entries].filter(([, entry]) => entry.revision >= refreshRevision);
    setSnapshot({ refreshRevision, entries: new Map(active) });
  }

  const setOverride = useCallback((id: string, update: (previous: T | undefined) => T | undefined, pending = false) => {
    const revision = pending ? Infinity : requestRevision();
    setSnapshot((current) => {
      const value = update(current.entries.get(id)?.value);
      if (value === undefined) return current;
      return { ...current, entries: new Map(current.entries).set(id, { value, revision }) };
    });
  }, [requestRevision]);

  const getOverride = (id: string) => {
    const entry = snapshot.entries.get(id);
    return entry && entry.revision >= refreshRevision ? entry.value : undefined;
  };

  return { getOverride, setOverride };
}
