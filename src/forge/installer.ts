import { kvs } from '@forge/kvs';
import { configKey } from '../domain/keys';
import { installerAccountIdFromPayload } from '../install/lifecycle';

/**
 * Installer capture via the app lifecycle trigger (avi:forge:installed:app /
 * avi:forge:upgraded:app), whose payload carries `installerAccountId`
 * (optional per the official Forge life-cycle events reference).
 *
 * Deliberately NOT captured from user-context resolver invocations: the
 * first person to open a panel or page must not silently become the
 * fallback reviewer (security hardening requirement). When no installer has
 * been recorded by the lifecycle event and no explicit fallback reviewers
 * are configured, routing refuses with a clear error instead of guessing.
 *
 * Pure payload parsing lives in src/install/lifecycle.ts (unit-tested).
 */
export async function loadInstallerAccountId(): Promise<string | null> {
  const stored = (await kvs.get(configKey('installer'))) as { accountId?: string } | undefined;
  return stored?.accountId ?? null;
}

/**
 * Lifecycle trigger handler. The first recorded installer wins; later
 * install/upgrade events never replace them, so re-installs cannot rotate
 * the fallback reviewer identity behind anyone's back.
 */
export async function recordFromLifecycle(payload: unknown): Promise<'recorded' | 'kept' | 'no-account-id'> {
  const accountId = installerAccountIdFromPayload(payload);
  if (!accountId) {
    console.log('decision-dna lifecycle: event received without installerAccountId; fallback reviewer unchanged');
    return 'no-account-id';
  }
  const existing = await loadInstallerAccountId();
  if (existing) {
    console.log('decision-dna lifecycle: installer already recorded; keeping existing (first-wins)');
    return 'kept';
  }
  await kvs.set(configKey('installer'), { accountId, recordedAt: new Date().toISOString() });
  console.log('decision-dna lifecycle: installer recorded from lifecycle event');
  return 'recorded';
}
