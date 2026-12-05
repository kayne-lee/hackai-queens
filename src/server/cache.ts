import { db } from "~/server/db";

/**
 * DB-backed response cache for third-party scrapes (ScrapeCreators, Overpass,
 * business websites). Repeat discovery runs, reseeds and HMR reloads hit the
 * cache instead of burning API credits or tripping rate limits.
 *
 * - Only values returned by `fn` are cached; a thrown error is never cached.
 * - Return a sentinel (e.g. `{ notFound: true }`) from `fn` to negative-cache.
 * - Cache read/write failures fall through to `fn`; caching is best-effort.
 */

export const HOUR = 60 * 60 * 1000;
export const DAY = 24 * HOUR;

/** In-flight dedupe so concurrent callers share one upstream request. */
const inflight = new Map<string, Promise<unknown>>();

export async function cached<T>(
  key: string,
  ttlMs: number,
  fn: () => Promise<T>,
): Promise<T> {
  try {
    const hit = await db.scrapeCache.findUnique({ where: { key } });
    if (hit && hit.expiresAt.getTime() > Date.now()) {
      return JSON.parse(hit.value) as T;
    }
  } catch {
    // corrupt row or DB hiccup: refetch
  }

  const pending = inflight.get(key) as Promise<T> | undefined;
  if (pending) return pending;

  const run = (async () => {
    const value = await fn();
    try {
      const expiresAt = new Date(Date.now() + ttlMs);
      const serialized = JSON.stringify(value ?? null);
      await db.scrapeCache.upsert({
        where: { key },
        update: { value: serialized, expiresAt, createdAt: new Date() },
        create: { key, value: serialized, expiresAt },
      });
    } catch {
      // caching is best-effort
    }
    return value;
  })();

  inflight.set(key, run);
  try {
    return await run;
  } finally {
    inflight.delete(key);
  }
}

/** Remove expired cache rows. Cheap; safe to call at the start of a run. */
export async function pruneExpiredCache(): Promise<number> {
  try {
    const { count } = await db.scrapeCache.deleteMany({
      where: { expiresAt: { lt: new Date() } },
    });
    return count;
  } catch {
    return 0;
  }
}
