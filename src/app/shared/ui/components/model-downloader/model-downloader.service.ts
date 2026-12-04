import { inject, Service, computed } from '@angular/core';
import { AiModelCacheService } from '@/core/services/ai/ai-model-cache.service';
import { NAVIGATOR } from '@/core/consts/window.const';
import { createOnlineStatusSignal } from '@/core/utils/network.utils';

@Service()
export class ModelDownloaderService {
  readonly #cacheService = inject(AiModelCacheService);
  readonly #navigator = inject(NAVIGATOR);

  // Load-time network tracking signal
  readonly isOnline = createOnlineStatusSignal(this.#navigator);

  // Directly reference already-read-only signals to simplify the reactive graph
  readonly models = this.#cacheService.models;
  readonly isAllCached = this.#cacheService.allCached;
  readonly isDownloading = this.#cacheService.isAnyDownloading;
  readonly hasError = this.#cacheService.hasAnyError;

  // Disable button if offline and not all models are cached yet
  readonly isDownloadDisabled = computed(() => !this.isOnline() && !this.isAllCached());

  /**
   * Delegates parallel multi-model downloading to the core caching layer.
   */
  async downloadAllModels(): Promise<void> {
    return this.#cacheService.downloadAllModels();
  }
}
