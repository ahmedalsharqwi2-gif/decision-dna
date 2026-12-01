import { kvs } from '@forge/kvs';
import { DEFAULT_CONFIG } from '../domain/config';
import { configKey } from '../domain/keys';
import type { DriftConfig } from '../domain/types';

/**
 * Loads the drift config from app storage, layered over defaults.
 * Integration-pending: uses the top-level KVS store (storage:app scope),
 * exercised only on a real site. Unit tests inject a plain object instead.
 */
export async function loadDriftConfig(): Promise<DriftConfig> {
  const stored = (await kvs.get(configKey('drift'))) as Partial<DriftConfig> | undefined;
  return { ...DEFAULT_CONFIG, ...(stored ?? {}) };
}
