/**
 * Pure parsing for Forge app life-cycle event payloads
 * (avi:forge:installed:app / avi:forge:upgraded:app).
 *
 * Payload shape per the official Forge life-cycle events reference:
 *   { id: string, installerAccountId?: string, app: {...}, environment?... }
 * `installerAccountId` is OPTIONAL - a defensive parser must tolerate its
 * absence and never invent an identity.
 */
export function installerAccountIdFromPayload(payload: unknown): string | null {
  if (payload === null || typeof payload !== 'object') return null;
  const value = (payload as Record<string, unknown>).installerAccountId;
  return typeof value === 'string' && value.length > 0 ? value : null;
}
