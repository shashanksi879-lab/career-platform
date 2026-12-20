export const GEMINI_FLASH_MODEL = "gemini-3.8-flash";
export const DAILY_AI_LIMIT = 10;

const dailyUsage = new Map<string, { date: string; count: number }>();

export function getTodayKey(): string {
  return new Date().toISOString().slice(0, 10);
}

export function getRemainingAiCount(userId: string): number {
  const today = getTodayKey();
  const entry = dailyUsage.get(userId);
  if (!entry || entry.date !== today) return DAILY_AI_LIMIT;
  return Math.max(0, DAILY_AI_LIMIT - entry.count);
}

export function incrementAiUsage(userId: string): void {
  const today = getTodayKey();
  const entry = dailyUsage.get(userId);
  if (!entry || entry.date !== today) {
    dailyUsage.set(userId, { date: today, count: 1 });
  } else {
    entry.count += 1;
  }
}
