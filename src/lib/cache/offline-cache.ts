const CACHE_PREFIX = "tripoli_traffic_cache_v1:";
const DEFAULT_TTL_MS =
  Number(process.env.NEXT_PUBLIC_OFFLINE_CACHE_TTL_MINUTES ?? "30") * 60_000;

interface CacheEnvelope<T> {
  savedAt: number;
  ttlMs: number;
  payload: T;
}

export function saveOfflineCache<T>(key: string, payload: T, ttlMs = DEFAULT_TTL_MS): void {
  if (typeof window === "undefined") return;
  try {
    const envelope: CacheEnvelope<T> = {
      savedAt: Date.now(),
      ttlMs,
      payload,
    };
    window.localStorage.setItem(`${CACHE_PREFIX}${key}`, JSON.stringify(envelope));
  } catch {
    // Storage quota exceeded or private browsing; fail gracefully
  }
}

export function loadOfflineCache<T>(key: string): T | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(`${CACHE_PREFIX}${key}`);
    if (!raw) return null;
    const envelope = JSON.parse(raw) as CacheEnvelope<T>;
    if (Date.now() - envelope.savedAt > envelope.ttlMs) {
      window.localStorage.removeItem(`${CACHE_PREFIX}${key}`);
      return null;
    }
    return envelope.payload;
  } catch {
    return null;
  }
}
