import { kvs } from '@forge/kvs';
import { DEFAULT_CONFIG } from '../domain/config';
import { configKey } from '../domain/keys';
import type { DriftConfig } from '../domain/types';
import { effectiveFallbackReviewerIds } from '../install/fallback';
import { loadInstallerAccountId } from './installer';

/**
 * Loads the drift config from app storage, layered over defaults, with the
 * captured installer as the default fallback reviewer when no explicit
 * fallback list is configured. Integration-pending: uses the top-level KVS
 * store (storage:app scope), exercised only on a real site. Unit tests
 * inject a plain object instead.
 */
export async function loadDriftConfig(): Promise<DriftConfig> {
  const stored = (await kvs.get(configKey('drift'))) as Partial<DriftConfig> | undefined;
  const merged: DriftConfig = { ...DEFAULT_CONFIG, ...(stored ?? {}) };
  const installer = await loadInstallerAccountId();
  return { ...merged, fallbackReviewerIds: effectiveFallbackReviewerIds(merged, installer) };
}
