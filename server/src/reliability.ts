import type { Platform, PlatformStatus } from './types.ts';

export function diagnostics(status: Record<Platform, PlatformStatus>, since: Partial<Record<Platform, number>>, now = Date.now()) {
  const platforms = Object.entries(status).map(([key, { state, checks }]) => {
    const platform = key as Platform;
    const seconds = Math.floor((now - (since[platform] ?? now)) / 1000);
    const overdue = checks?.next != null && now > checks.next + 60000;
    return { platform, state, seconds, ...(checks && { checks }), degraded: overdue || state === 'error' || (state === 'connecting' && seconds >= 120) };
  });
  return { ok: !platforms.some(p => p.degraded), platforms };
}

export function rateLimited(error: any): boolean {
  return [error, ...(error?.config?.requestErrs ?? [])].some(e =>
    e?.response?.status === 429 || /rate.?limit|429/i.test(String(e?.message) + e?.constructor?.name));
}

export function retryDelay(attempt: number, limited: boolean) {
  return Math.min(limited ? 900000 : 300000, (limited ? 120000 : 15000) * 2 ** Math.min(attempt, 5));
}

export async function bounded<T>(work: Promise<T>, ms: number): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  try {
    return await Promise.race([work, new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error('TikTok lookup timed out')), ms);
    })]);
  } finally { clearTimeout(timer); }
}

export async function detectRoom(conn: { fetchIsLive(): Promise<boolean>; fetchRoomId(): Promise<string> }, attempt: number, current: () => boolean) {
  try {
    const live = await conn.fetchIsLive();
    if (live === false) return null;
    if (live !== true) throw Error('Unknown live status');
  } catch (err) {
    // Occasionally try independent room discovery if status checks stay inconclusive.
    if (rateLimited(err) || attempt % 3 !== 2) throw err;
  }
  if (!current()) return null;
  const id = await conn.fetchRoomId();
  if (!id || id === '0') throw new Error('Missing room ID');
  return id;
}
