import FileProxyCache from '@/assets/FileProxyCache.min.js';
import type { AiModelId } from '@/core/ai/ai-model.const';
import { AI_CACHE_NAME, AI_MODEL_IDS, AI_MODEL_URLS, HUNDRED } from '@/core/ai/ai-model.const';
import { WINDOW } from '@/core/tokens/window.const';
import type { AiModelCacheItem } from '@/core/ai/ai-model-cache-item.interface';
import type { CacheState } from '@/core/ai/cache-state.interface';
import type { CacheStatus } from '@/core/ai/cache-status.type';
import { computed, inject, Service, signal } from '@angular/core';
import {
  createCacheState,
  createInitialStates,
  findPendingIds,
  inspectInitialCacheState,
  parseProgressPercentage,
} from './ai-model-cache.util';

const MODEL_IDS = Object.values(AI_MODEL_IDS);

@Service()
export class AiModelCacheService {
  readonly #window = inject(WINDOW);
  readonly #cacheStorage = this.#window && 'caches' in this.#window ? this.#window.caches : null;

  // Unified backing signal tracking cache state per model ID
  readonly #states = signal<Record<AiModelId, CacheState>>(createInitialStates(MODEL_IDS));

  // Promise-Init Lock: tracks the background startup cache storage inspection
  readonly #initPromise: Promise<void>;

  #cacheByUrl = new Map<string, string>();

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

  private updateModelState(id: AiModelId, state: CacheState): void {
    this.#states.update((prev) => ({
      ...prev,
      [id]: state,
    }));
  }

  /**
   * Handles chunk-by-chunk download progress updates for a specific model.
   */
  private handleDownloadProgress(id: AiModelId, textUpdate: string): void {
    const percent = parseProgressPercentage(textUpdate);
    if (percent !== null) {
      this.updateModelState(id, createCacheState('downloading', percent));
    }
  }

  private async checkInitialCacheState(): Promise<void> {
    const initialStates = await inspectInitialCacheState(MODEL_IDS, this.#cacheStorage, this.#window);
    this.#states.set(initialStates);
  }

  /**
   * Downloads and caches a model by ID using the local vendored FileProxyCache library.
   * Updates per-model progress signals in real-time.
   */
  private async downloadModel(id: AiModelId = AI_MODEL_IDS.GEMMA_4): Promise<string> {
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

    // find all IDs with the same model URL and mark them as downloading
    const idsWithSameUrl = MODEL_IDS.filter((modelId) => AI_MODEL_URLS[modelId] === modelUrl);
    this.setBatchCacheStatus(idsWithSameUrl, 'downloading', 0);

    try {
      // Execute the local cache proxy loader with our per-model progress callback
      const localBlobUrl = await FileProxyCache.loadFromURL(modelUrl, (textUpdate: string) => {
        for (const modelId of idsWithSameUrl) {
          this.handleDownloadProgress(modelId, textUpdate);
        }
      });

      if (!localBlobUrl) {
        throw new Error(`Failed to download and cache model "${id}".`);
      }

      // Update the cacheByUrl map for all models sharing the same Blob URL
      for (const modelId of idsWithSameUrl) {
        this.#cacheByUrl.set(AI_MODEL_URLS[modelId], localBlobUrl);
      }
      this.setBatchCacheStatus(idsWithSameUrl, 'cached', HUNDRED);
      return localBlobUrl;
    } catch (err) {
      console.error(`Error downloading and caching AI model "${id}":`, err);
      this.setBatchCacheStatus(idsWithSameUrl, 'error');
      throw err;
    }
  }

  private setBatchCacheStatus(
    idsWithSameUrl: AiModelId[],
    status: CacheStatus = 'downloading',
    progress?: number,
  ): void {
    for (const modelId of idsWithSameUrl) {
      this.updateModelState(modelId, createCacheState(status, progress));
    }
  }

  /**
   * Downloads and caches all un-cached models in parallel.
   * Preserves successfully cached models if another model fails.
   */
  async downloadAllModels(): Promise<void> {
    await this.#initPromise;

    const pendingIds = findPendingIds(MODEL_IDS, this.#states());
    const results = await Promise.allSettled(pendingIds.map((id) => this.downloadModel(id)));
    const firstRejection = results.find((result): result is PromiseRejectedResult => result.status === 'rejected');

    if (firstRejection) {
      throw firstRejection.reason;
    }
  }

  /**
   * Fast getter to retrieve a cached model's local blob URL by ID if it exists.
   */
  async getModelUrl(id: AiModelId = AI_MODEL_IDS.GEMMA_4): Promise<string | null> {
    // Await background initialization to ensure the cache state is correct
    await this.#initPromise;

    if (this.#states()[id].status === 'cached') {
      try {
        const modelUrl = AI_MODEL_URLS[id];
        const isCached = this.#cacheByUrl.has(modelUrl);
        if (!isCached) {
          const newBlobUrl = await FileProxyCache.loadFromURL(AI_MODEL_URLS[id]);
          if (newBlobUrl) {
            this.#cacheByUrl.set(modelUrl, newBlobUrl);
          }
        }
        return this.#cacheByUrl.get(modelUrl) || null;
      } catch (err) {
        console.error(`Error loading model "${id}" from local cache:`, err);
        return null;
      }
    }
    return null;
  }
}
