function parsePositiveInt(raw: string | undefined, fallback: number): number {
  const parsed = Number(raw);
  return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : fallback;
}

export const JOB_AGGREGATOR_SETTINGS = {
  /** Jobs older than this many days are removed (override via MAX_JOB_AGE_DAYS env var). */
  get maxJobAgeDays(): number {
    return parsePositiveInt(process.env.MAX_JOB_AGE_DAYS, 60);
  },

  /** Provider results cache duration in minutes (override via PROVIDER_CACHE_TTL_MINUTES). */
  get providerCacheTtlMinutes(): number {
    return parsePositiveInt(process.env.PROVIDER_CACHE_TTL_MINUTES, 20);
  },
};
