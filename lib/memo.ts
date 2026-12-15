/**
 * Tiny TTL + in-flight memoizer for API lookups. Identical concurrent calls
 * share one request; repeat calls within the TTL are free.
 */
export function memoizeAsync<A extends unknown[], R>(
  fn: (...args: A) => Promise<R>,
  keyOf: (...args: A) => string,
  options: { ttlMs: number; maxEntries?: number; shouldCache?: (r: R) => boolean }
): (...args: A) => Promise<R> {
  const cache = new Map<string, { value: R; expires: number }>();
  const inflight = new Map<string, Promise<R>>();
  const max = options.maxEntries ?? 50;

  return async (...args: A) => {
    const key = keyOf(...args);
    const hit = cache.get(key);
    if (hit && hit.expires > Date.now()) return hit.value;
    const pending = inflight.get(key);
    if (pending) return pending;

    const p = fn(...args)
      .then((value) => {
        if (!options.shouldCache || options.shouldCache(value)) {
          cache.set(key, { value, expires: Date.now() + options.ttlMs });
          while (cache.size > max) cache.delete(cache.keys().next().value as string);
        }
        return value;
      })
      .finally(() => inflight.delete(key));
    inflight.set(key, p);
    return p;
  };
}
