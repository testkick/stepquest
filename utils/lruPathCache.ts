/**
 * ============================================================================
 * LRU PATH CACHE – Bounded Least-Recently-Used Cache for Street Path Previews
 * ============================================================================
 *
 * Prevents memory churn from unbounded accumulation of street-path coordinate
 * arrays during carousel browsing. Each cached entry can hold 50-200 LatLng
 * objects, so an uncapped cache causes significant heap pressure during rapid
 * mission swiping.
 *
 * DESIGN:
 * - Fixed capacity (default: 8 entries – silent background cache only)
 * - LRU eviction: the least recently accessed entry is ZEROED OUT then dropped
 * - Uses Map<key, value> insertion order for O(1) LRU tracking (no linked list)
 * - CRITICAL: toRecord() is intentionally REMOVED. The cache is a pure retrieval
 *   store. React state must NEVER hold all cached paths simultaneously.
 *   Only the single focused mission's path should live in React state.
 *
 * MEMORY SAFETY:
 * - On eviction: arr.length = 0 immediately releases the coordinate data from
 *   the array object, allowing GC to reclaim the LatLng structs even if any
 *   stale reference to the array still exists elsewhere.
 * - On delete/clear: same zero-out pattern applied to ALL removed entries.
 * - This prevents the "staircase" heap pattern where evicted arrays linger
 *   until a full GC cycle.
 *
 * USAGE:
 *   const cache = new LRUPathCache(8);
 *   cache.set('mission-123', [ { latitude, longitude }, ... ]);
 *   const path = cache.get('mission-123'); // moves to MRU position
 *   // DO NOT call toRecord() – use focusedPreviewPath state instead
 */

export type PathLatLng = { latitude: number; longitude: number };

export class LRUPathCache {
  private readonly cache = new Map<string, PathLatLng[]>();
  private readonly capacity: number;

  constructor(capacity = 8) {
    this.capacity = Math.max(1, capacity);
  }

  /**
   * Returns the cached path for `key` and promotes it to the MRU position.
   * Returns `undefined` if the key is not in the cache.
   */
  get(key: string): PathLatLng[] | undefined {
    const value = this.cache.get(key);
    if (value !== undefined) {
      // Re-insert at the end to mark as most recently used
      this.cache.delete(key);
      this.cache.set(key, value);
    }
    return value;
  }

  /** Returns true if the key exists in the cache (no LRU order side-effect). */
  has(key: string): boolean {
    return this.cache.has(key);
  }

  /**
   * Stores `value` for `key`.
   * - If the key already exists, its value is updated in place (no eviction).
   * - If at capacity and key is new, the LRU (oldest) entry is ZEROED OUT
   *   and evicted to immediately release the coordinate array memory.
   */
  set(key: string, value: PathLatLng[]): void {
    if (this.cache.has(key)) {
      // Refresh: zero-out old array first to release its memory, then replace
      const old = this.cache.get(key);
      if (old && old !== value) {
        old.length = 0; // Release coordinate data immediately
      }
      this.cache.delete(key);
    } else if (this.cache.size >= this.capacity) {
      // Evict least recently used (first entry in Map iteration order)
      const lruKey = this.cache.keys().next().value;
      if (lruKey !== undefined) {
        // ZERO OUT the evicted array immediately – allows GC to reclaim
        // the coordinate structs even if a stale ref exists elsewhere
        const evictedArr = this.cache.get(lruKey);
        if (evictedArr) {
          evictedArr.length = 0;
        }
        this.cache.delete(lruKey);
      }
    }
    this.cache.set(key, value);
  }

  /**
   * Removes a single key, zeroing out its array first.
   * No-op if key is not present.
   */
  delete(key: string): void {
    const arr = this.cache.get(key);
    if (arr) {
      arr.length = 0; // Release coordinate data before removing reference
    }
    this.cache.delete(key);
  }

  /**
   * Removes all entries, zeroing out every array first to immediately
   * release all coordinate memory without waiting for GC.
   */
  clear(): void {
    this.cache.forEach((arr) => {
      arr.length = 0; // Zero each coordinate array before releasing
    });
    this.cache.clear();
  }

  /** Number of currently cached entries. */
  get size(): number {
    return this.cache.size;
  }
}
