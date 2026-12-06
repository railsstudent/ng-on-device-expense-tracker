import { WINDOW } from '@/core/tokens/window.const';
import { AiModelCacheService } from '@/core/ai/ai-model-cache.service';
import { CloudDownloadIconComponent } from '@/shared/ui/icons/cloud-download-icon.component';
import { SyncIconComponent } from '@/shared/ui/icons/sync-icon.component';
import { Component, computed, inject } from '@angular/core';

@Component({
  selector: 'app-model-downloader',
  imports: [SyncIconComponent, CloudDownloadIconComponent],
  templateUrl: './model-downloader.component.html',
  styleUrls: ['./model-downloader.component.css'],
})
export class ModelDownloaderComponent {
  readonly #cacheService = inject(AiModelCacheService);
  readonly #window = inject(WINDOW);

  // Direct, lightweight references to the cache service's read-only signals
  protected readonly models = this.#cacheService.models;
  protected readonly isAllDownloaded = this.#cacheService.allCached;
  protected readonly isDownloading = this.#cacheService.isAnyDownloading;
  protected readonly hasError = this.#cacheService.hasAnyError;
  protected readonly isDownloadDisabled = computed(
    () => !(this.#window?.navigator?.onLine ?? true) || this.isDownloading(),
  );

  /**
   * Invokes parallel download for all configured on-device AI models.
   */
  protected async startDownload(): Promise<void> {
    if (this.isDownloading() || this.isAllDownloaded()) {
      return;
    }

    try {
      await this.#cacheService.downloadAllModels();
    } catch (err) {
      console.error('Failed to download model weights:', err);
    }
  }
}
