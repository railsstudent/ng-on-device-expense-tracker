import FileProxyCache from '@/assets/FileProxyCache.min.js';
import type { AiModelId } from '@/core/consts/ai-model.const';
import { AI_CACHE_NAME, AI_MODEL_IDS, AI_MODEL_URLS, DEFAULT_MODEL_ID } from '@/core/consts/ai-model.const';
import { WINDOW } from '@/core/consts/window.const';
import type { AiModelCacheItem } from '@/core/services/ai/ai-model-cache-item.interface';
import type { CacheState } from '@/core/services/ai/cache-state.interface';
import type { CacheStatus } from '@/core/services/ai/cache-status.type';
import { computed, inject, Service, signal } from '@angular/core';

const MODEL_IDS = Object.values(AI_MODEL_IDS);
const HUNDRED = 100;

/**
 * Creates a cache state snapshot for a model.
 */
function createCacheState(status: CacheStatus, progress = 0): CacheState {
  return {
    status,
    progress,
  };
}

function createInitialStates(): Record<AiModelId, CacheState> {
  return {
    [AI_MODEL_IDS.GEMMA_4]: createCacheState('not-downloaded'),
    [AI_MODEL_IDS.EMBEDDING_GEMMA_2]: createCacheState('not-downloaded'),
  };
}

@Service()
export class AiModelCacheService {
  readonly #window = inject(WINDOW);
  readonly #cacheStorage = this.#window && 'caches' in this.#window ? this.#window.caches : null;

  // Unified backing signal tracking cache state per model ID
  readonly #states = signal<Record<AiModelId, CacheState>>(createInitialStates());

  // Promise-Init Lock: tracks the background startup cache storage inspection
  readonly #initPromise: Promise<void>;

  // Public read-only computed signals for multi-model UI and consumers
  readonly models = computed<AiModelCacheItem[]>(() =>
    MODEL_IDS.map((id) => ({
      id,
      state: this.#states()[id],
    })),
  );

  readonly allCached = computed(() => MODEL_IDS.every((id) => this.#states()[id].status === 'cached'));

  readonly isAnyDownloading = computed(() => MODEL_IDS.some((id) => this.#states()[id].status === 'downloading'));

  readonly hasAnyError = computed(() => MODEL_IDS.some((id) => this.#states()[id].status === 'error'));

  constructor() {
    // Standard Angular-native check: only run cache setup and storage inspection in browser environments
    if (this.#window) {
      FileProxyCache.setCacheName(AI_CACHE_NAME);
      // Kick off background cache check and capture its promise
      this.#initPromise = this.checkInitialCacheState();
    } else {
      this.#initPromise = Promise.resolve();
    }
  }

  async sha256(message: string, win: Window | null): Promise<string | null> {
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

  private updateModelState(id: AiModelId, state: CacheState): void {
    this.#states.update((prev) => ({
      ...prev,
      [id]: state,
    }));
  }

  private parseProgressPercentage(text: string): number | null {
    if (!text) {
      return null;
    }

    const percentMatch = text.match(/(\d+)(?:\.\d+)?%/);
    if (percentMatch) {
      return parseInt(percentMatch[1], 10);
    }

    return null;
  }

  /**
   * Handles chunk-by-chunk download progress updates for a specific model.
   */
  private handleDownloadProgress(id: AiModelId, textUpdate: string): void {
    const percent = this.parseProgressPercentage(textUpdate);
    if (percent !== null) {
      this.updateModelState(id, createCacheState('downloading', percent));
    }
  }

  /**
   * Checks whether a single model's sharded weights exist in Cache Storage.
   */
  private async isModelSavedInCache(cache: Cache, id: AiModelId): Promise<boolean> {
    const modelUrl = AI_MODEL_URLS[id];
    const hash = await this.sha256(modelUrl, this.#window);
    const hashKey = hash ?? id;
    const metadata = await cache.match(hashKey);

    if (!metadata) {
      return false;
    }

    const text = await metadata.text();
    const shards = Number(text);
    return shards > 0;
  }

  /**
   * Checks the Cache Storage on startup for every configured model in parallel.
   */
  private async checkInitialCacheState(): Promise<void> {
    if (!this.#cacheStorage) {
      console.warn(
        'Cache Storage is not supported or available in this environment. ' +
          'Local AI model caching will be unavailable.',
      );
      this.#states.set(createInitialStates());
      return;
    }

    try {
      const cache = await this.#cacheStorage.open(AI_CACHE_NAME);
      const entries = await Promise.all(
        MODEL_IDS.map(async (id) => {
          const isCached = await this.isModelSavedInCache(cache, id);
          return [id, isCached ? createCacheState('cached', HUNDRED) : createCacheState('not-downloaded')] as const;
        }),
      );

      this.#states.set(Object.fromEntries(entries) as Record<AiModelId, CacheState>);
    } catch (err) {
      console.error('Error checking initial model cache status:', err);
      this.#states.set(createInitialStates());
    }
  }

  /**
   * Downloads and caches a model by ID using the local vendored FileProxyCache library.
   * Updates per-model progress signals in real-time.
   */
  async downloadModel(id: AiModelId = DEFAULT_MODEL_ID): Promise<string> {
    // 1. Await background initialization to prevent race conditions
    await this.#initPromise;

    const modelUrl = AI_MODEL_URLS[id];

    // 2. Short-circuit: if already cached, skip heavy downloads entirely
    if (this.#states()[id].status === 'cached') {
      const cachedUrl = await this.getModelUrl(id);
      if (cachedUrl) {
        return cachedUrl;
      }
    }

    if (!this.#cacheStorage) {
      throw new Error('Cache Storage is not supported in this environment.');
    }

    this.updateModelState(id, createCacheState('downloading'));

    try {
      // Execute the local cache proxy loader with our per-model progress callback
      const localBlobUrl = await FileProxyCache.loadFromURL(modelUrl, (textUpdate: string) =>
        this.handleDownloadProgress(id, textUpdate),
      );

      if (!localBlobUrl) {
        throw new Error(`Failed to download and cache model "${id}".`);
      }

      this.updateModelState(id, createCacheState('cached', HUNDRED));

      return localBlobUrl;
    } catch (err) {
      console.error(`Error downloading and caching AI model "${id}":`, err);
      this.updateModelState(id, createCacheState('error'));
      throw err;
    }
  }

  /**
   * Downloads and caches all un-cached models in parallel.
   * Preserves successfully cached models if another model fails.
   */
  async downloadAllModels(): Promise<void> {
    await this.#initPromise;

    const pendingIds = MODEL_IDS.filter((id) => this.#states()[id].status !== 'cached');
    const results = await Promise.allSettled(pendingIds.map((id) => this.downloadModel(id)));
    const firstRejection = results.find((result): result is PromiseRejectedResult => result.status === 'rejected');

    if (firstRejection) {
      throw firstRejection.reason;
    }
  }

  /**
   * Fast getter to retrieve a cached model's local blob URL by ID if it exists.
   */
  async getModelUrl(id: AiModelId = DEFAULT_MODEL_ID): Promise<string | null> {
    // Await background initialization to ensure the cache state is correct
    await this.#initPromise;

    if (this.#states()[id].status === 'cached') {
      try {
        return await FileProxyCache.loadFromURL(AI_MODEL_URLS[id]);
      } catch (err) {
        console.error(`Error loading model "${id}" from local cache:`, err);
        return null;
      }
    }
    return null;
  }
}
