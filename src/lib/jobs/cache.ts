import { JOB_AGGREGATOR_SETTINGS } from "@/lib/jobs/settings";
import type { JobPlatform, ProviderFetchResult } from "@/types/job";

interface ProviderCacheEntry {
  result: ProviderFetchResult;
  expiresAtMs: number;
}

const MAX_CACHE_ENTRIES = 300;

class ProviderResultCache {
  private store = new Map<string, ProviderCacheEntry>();

  buildKey(platform: JobPlatform, query: string, country: string): string {
    return `${platform}::${country.toUpperCase()}::${query.trim().toLowerCase()}`;
  }

  get(key: string, nowMs = Date.now()): ProviderFetchResult | null {
    const entry = this.store.get(key);
    if (!entry) return null;
    if (nowMs >= entry.expiresAtMs) {
      this.store.delete(key);
      return null;
    }
    return {
      ...entry.result,
      cached: true,
    };
  }

  set(
    key: string,
    result: ProviderFetchResult,
    ttlMs = JOB_AGGREGATOR_SETTINGS.providerCacheTtlMinutes * 60 * 1000,
    nowMs = Date.now()
  ): void {
    // Only cache successful provider responses so failures recover immediately
    if (result.status !== "ok") return;

    if (this.store.size >= MAX_CACHE_ENTRIES) {
      const oldestKey = this.store.keys().next().value;
      if (oldestKey !== undefined) {
        this.store.delete(oldestKey);
      }
    }

    this.store.set(key, {
      result: { ...result, cached: false },
      expiresAtMs: nowMs + ttlMs,
    });
  }

  clear(): void {
    this.store.clear();
  }
}

const globalForProviderCache = globalThis as unknown as {
  __providerResultCache?: ProviderResultCache;
};

export const providerCache =
  globalForProviderCache.__providerResultCache ?? new ProviderResultCache();

if (process.env.NODE_ENV !== "production") {
  globalForProviderCache.__providerResultCache = providerCache;
}
