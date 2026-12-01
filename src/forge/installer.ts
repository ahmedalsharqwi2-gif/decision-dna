import { kvs } from '@forge/kvs';
import { configKey } from '../domain/keys';

/**
 * Installer capture (integration-pending: top-level KVS, storage:app scope).
 *
 * The first user-context invocation records the invoking accountId as the
 * installer. Pure precedence logic lives in src/install/fallback.ts.
 */
export async function loadInstallerAccountId(): Promise<string | null> {
  const stored = (await kvs.get(configKey('installer'))) as { accountId?: string } | undefined;
  return stored?.accountId ?? null;
}

export async function recordInstallerIfMissing(accountId: string): Promise<void> {
  const existing = await loadInstallerAccountId();
  if (existing) return;
  await kvs.set(configKey('installer'), { accountId, recordedAt: new Date().toISOString() });
}
