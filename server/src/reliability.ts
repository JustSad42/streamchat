import type { Platform, PlatformStatus } from './types.ts';

export function diagnostics(status: Record<Platform, PlatformStatus>, since: Partial<Record<Platform, number>>, now = Date.now()) {
  const platforms = Object.entries(status).map(([key, { state }]) => {
    const platform = key as Platform;
    const seconds = Math.floor((now - (since[platform] ?? now)) / 1000);
    return { platform, state, seconds, degraded: state === 'error' || (state === 'connecting' && seconds >= 120) };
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

export async function detectRoom(conn: { fetchIsLive(): Promise<boolean>; fetchRoomId(): Promise<string> }, attempt: number, current: () => boolean) {
  try {
    if (!(await conn.fetchIsLive())) return null;
  } catch (err) {
    // Occasionally try independent room discovery if status checks stay inconclusive.
    if (rateLimited(err) || attempt % 3 !== 2) throw err;
  }
  if (!current()) return null;
  const id = await conn.fetchRoomId();
  if (!id || id === '0') throw new Error('Missing room ID');
  return id;
}
