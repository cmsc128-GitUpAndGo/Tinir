/**
 * FR9, FR10: photo order on a listing. The first photo is the cover students see. Returns a new array with the
 * item at `from` moved to `to`; out-of-range moves return the items unchanged.
 */
export function movePhoto<T>(items: readonly T[], from: number, to: number): T[] {
  const next = [...items];
  if (!Number.isInteger(from) || !Number.isInteger(to) || from === to || from < 0 || to < 0 || from >= items.length || to >= items.length) return next;
  const [moved] = next.splice(from, 1);
  next.splice(to, 0, moved);
  return next;
}
