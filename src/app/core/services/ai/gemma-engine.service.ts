import { AI_MODEL_IDS } from '@/core/consts/ai-model.const';
import { DestroyRef, Service, inject, injectAsync, onIdle } from '@angular/core';
import { Engine } from '@litert-lm/core';

@Service()
export class GemmaEngineService {
  readonly #getCacheService = injectAsync(
    () => import('@/core/services/ai/ai-model-cache.service').then((m) => m.AiModelCacheService),
    { prefetch: onIdle },
  );
  #engine: Engine | null = null;
  #initPromise: Promise<Engine> | null = null;
  #destroyRef = inject(DestroyRef);

  constructor() {
    this.#destroyRef.onDestroy(() => this.deleteEngine());
  }

  private async initializeEngine(): Promise<Engine> {
    try {
      const cacheService = await this.#getCacheService();
      const localBlobUrl = await cacheService.getModelUrl(AI_MODEL_IDS.GEMMA_4);
      if (!localBlobUrl) {
        throw new Error('Gemma 4 local weights are not cached in the browser yet. Please download them first.');
      }

      const instance = await Engine.create({
        model: localBlobUrl,
        mainExecutorSettings: {
          maxNumTokens: 4096,
        },
      });

      this.#engine = instance;
      this.#initPromise = null;
      return instance;
    } catch (err) {
      console.error('Error initializing LiteRT-LM engine:', err);
      this.#initPromise = null;
      throw err;
    }
  }

  /**
   * Lazily initializes and returns the shared singleton WebGPU Engine instance.
   * Leverages a cached Promise lock to prevent concurrent overlapping model loads.
   */
  getEngine(): Promise<Engine> {
    if (this.#engine) {
      return Promise.resolve(this.#engine);
    }

    if (!this.#initPromise) {
      this.#initPromise = this.initializeEngine();
    }

    return this.#initPromise;
  }

  /**
   * Releases the shared Engine WebGPU and Web Worker resources cleanly.
   */
  async deleteEngine(): Promise<void> {
    if (this.#engine) {
      try {
        await this.#engine.delete();
      } catch (err) {
        console.warn('Error releasing LiteRT-LM engine resources:', err);
      }
      this.#engine = null;
    }
    this.#initPromise = null;
  }
}
