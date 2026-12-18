const store = new Map<string, unknown>();
const LIMIT = 16;

/** Remembers recent planner results so mode toggles reuse the last answer. */
export function rememberPlan<T>(key: string, make: () => T): T {
  const hit = store.get(key) as T | undefined;
  if (hit !== undefined) {
    store.delete(key);
    store.set(key, hit);
    return hit;
  }
  const value = make();
  store.set(key, value);
  if (store.size > LIMIT) {
    const oldest = store.keys().next().value;
    if (oldest !== undefined) store.delete(oldest);
  }
  return value;
}
