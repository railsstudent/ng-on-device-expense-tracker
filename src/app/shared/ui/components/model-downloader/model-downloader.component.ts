import { Component, inject } from '@angular/core';
import { ModelDownloaderService } from './model-downloader.service';

@Component({
  selector: 'app-model-downloader',
  templateUrl: './model-downloader.component.html',
  styleUrls: ['./model-downloader.component.css'],
})
export class ModelDownloaderComponent {
  readonly #service = inject(ModelDownloaderService);

  // Direct, lightweight references to the service's read-only signals (no computed wrappers)
  protected readonly models = this.#service.models;
  protected readonly isAllDownloaded = this.#service.isAllCached;
  protected readonly isDownloading = this.#service.isDownloading;
  protected readonly hasError = this.#service.hasError;
  protected readonly isDownloadDisabled = this.#service.isDownloadDisabled;

  /**
   * Invokes parallel download for all configured on-device AI models.
   */
  protected startDownload(): void {
    if (this.isDownloading() || this.isAllDownloaded()) {
      return;
    }
    this.#service.downloadAllModels().catch((err) => {
      console.error('Failed to download model weights:', err);
    });
  }
}
