import type { AiModelId } from './ai-model.const';
import { AI_CACHE_NAME, AI_MODEL_URLS, HUNDRED } from './ai-model.const';
import type { CacheState } from './cache-state.interface';
import type { CacheStatus } from './cache-status.type';

/**
 * Creates a cache state snapshot for a model.
 */
export function createCacheState(status: CacheStatus, progress = 0): CacheState {
  return {
    status,
    progress,
  };
}

export function createInitialStates(modelIds: AiModelId[]): Record<AiModelId, CacheState> {
  return Object.fromEntries(modelIds.map((id) => [id, createCacheState('not-downloaded')])) as Record<
    AiModelId,
    CacheState
  >;
}

async function sha256(message: string, win: Window | null): Promise<string | null> {
  const HEX_RADIX = 16;

  if (!win?.crypto?.subtle) {
    return null;
  }

  try {
    const encoder = new TextEncoder();
    const data = encoder.encode(message);
    const hashBuffer = await win.crypto.subtle.digest('SHA-256', data);
    const hashArray = Array.from(new Uint8Array(hashBuffer));
    return hashArray.map((byte) => byte.toString(HEX_RADIX).padStart(2, '0')).join('');
  } catch (err) {
    console.error('Error generating SHA-256 hash:', err);
    return null;
  }
}

/**
 * Checks whether a single model's sharded weights exist in Cache Storage.
 */
async function isModelSavedInCache(cache: Cache, id: AiModelId, win: Window | null): Promise<boolean> {
  const modelUrl = AI_MODEL_URLS[id];
  const hash = await sha256(modelUrl, win);
  const hashKey = hash ?? id;
  const metadata = await cache.match(hashKey);

  if (!metadata) {
    return false;
  }

  const text = await metadata.text();
  const shards = Number(text);
  return shards > 0;
}

export function parseProgressPercentage(text: string): number | null {
  if (!text) {
    return null;
  }

  const percentMatch = text.match(/(\d+)(?:\.\d+)?%/);
  if (percentMatch) {
    return parseInt(percentMatch[1], 10);
  }

  return null;
}

export function findPendingIds(modelIds: AiModelId[], modelStates: Record<AiModelId, CacheState>): AiModelId[] {
  const seenModelUrl = new Set<string>();
  const pendingIds = modelIds.filter((id) => {
    if (seenModelUrl.has(AI_MODEL_URLS[id]) || modelStates[id].status === 'cached') {
      return false;
    }

    seenModelUrl.add(AI_MODEL_URLS[id]);
    return true;
  });
  return pendingIds;
}

export async function inspectInitialCacheState(
  modelIds: AiModelId[],
  cacheStorage: CacheStorage | null,
  win: Window | null,
): Promise<Record<AiModelId, CacheState>> {
  if (!cacheStorage) {
    return createInitialStates(modelIds);
  }

  try {
    const cache = await cacheStorage.open(AI_CACHE_NAME);
    const entries = await Promise.all(
      modelIds.map(async (id) => {
        const isCached = await isModelSavedInCache(cache, id, win);
        return [id, isCached ? createCacheState('cached', HUNDRED) : createCacheState('not-downloaded')] as const;
      }),
    );

    return Object.fromEntries(entries) as Record<AiModelId, CacheState>;
  } catch (err) {
    console.error('Error checking initial model cache status:', err);
    return createInitialStates(modelIds);
  }
}
