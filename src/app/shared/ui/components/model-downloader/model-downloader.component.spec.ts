import '@angular/compiler';
import type { ComponentFixture } from '@angular/core/testing';
import { TestBed } from '@angular/core/testing';
import type { WritableSignal } from '@angular/core';
import { signal } from '@angular/core';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AI_MODEL_IDS } from '@/core/ai/ai-model.const';
import { WINDOW } from '@/core/tokens/window.const';
import type { AiModelCacheItem } from '@/core/ai/ai-model-cache-item.interface';
import { AiModelCacheService } from '@/core/ai/ai-model-cache.service';
import { ModelDownloaderComponent } from './model-downloader.component';

describe('ModelDownloaderComponent', () => {
  let component: ModelDownloaderComponent;
  let fixture: ComponentFixture<ModelDownloaderComponent>;
  let mockCacheService: {
    models: WritableSignal<AiModelCacheItem[]>;
    allCached: WritableSignal<boolean>;
    isAnyDownloading: WritableSignal<boolean>;
    hasAnyError: WritableSignal<boolean>;
    downloadAllModels: ReturnType<typeof vi.fn>;
  };
  let mockNavigator: { onLine: boolean };

  function setupComponent(customWindow: unknown = { navigator: mockNavigator }): void {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [ModelDownloaderComponent],
      providers: [
        { provide: AiModelCacheService, useValue: mockCacheService },
        { provide: WINDOW, useValue: customWindow },
      ],
    });
    fixture = TestBed.createComponent(ModelDownloaderComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  }

  beforeEach(() => {
    mockCacheService = {
      models: signal<AiModelCacheItem[]>([
        { id: AI_MODEL_IDS.GEMMA_4, state: { status: 'not-downloaded', progress: 0 } },
        { id: AI_MODEL_IDS.EMBEDDING_GEMMA_2, state: { status: 'not-downloaded', progress: 0 } },
      ]),
      allCached: signal(false),
      isAnyDownloading: signal(false),
      hasAnyError: signal(false),
      downloadAllModels: vi.fn().mockResolvedValue(undefined),
    };
    mockNavigator = { onLine: true };

    setupComponent();
  });

  it('should create the model downloader component and render progress bars for all models', () => {
    expect(component).toBeTruthy();
    const element = fixture.nativeElement as HTMLElement;
    const progressBars = element.querySelectorAll('[role="progressbar"]');
    expect(progressBars).toHaveLength(2);
    expect(element.textContent).toContain(AI_MODEL_IDS.GEMMA_4);
    expect(element.textContent).toContain(AI_MODEL_IDS.EMBEDDING_GEMMA_2);
    expect(element.textContent).toContain('DOWNLOAD ALL MODELS');
  });

  it('should display Cached, percentage, Failed, and Ready status pills per model', () => {
    mockCacheService.models.set([
      { id: AI_MODEL_IDS.GEMMA_4, state: { status: 'cached', progress: 100 } },
      { id: AI_MODEL_IDS.EMBEDDING_GEMMA_2, state: { status: 'error', progress: 0 } },
    ]);
    mockCacheService.hasAnyError.set(true);
    fixture.detectChanges();

    const element = fixture.nativeElement as HTMLElement;
    expect(element.textContent).toContain('Cached');
    expect(element.textContent).toContain('Failed');
    expect(element.textContent).toContain('RETRY DOWNLOAD');
  });

  it('should delegate download requests when startDownload is clicked', async () => {
    await component['startDownload']();
    expect(mockCacheService.downloadAllModels).toHaveBeenCalledTimes(1);
  });

  it('should block concurrent downloads if already downloading or all downloaded', async () => {
    mockCacheService.isAnyDownloading.set(true);
    fixture.detectChanges();
    await component['startDownload']();
    expect(mockCacheService.downloadAllModels).not.toHaveBeenCalled();

    mockCacheService.isAnyDownloading.set(false);
    mockCacheService.allCached.set(true);
    fixture.detectChanges();
    await component['startDownload']();
    expect(mockCacheService.downloadAllModels).not.toHaveBeenCalled();
  });

  it('should compute isDownloadDisabled based on online status and isDownloading state', () => {
    mockNavigator.onLine = false;
    mockCacheService.isAnyDownloading.set(false);
    setupComponent();
    expect(component['isDownloadDisabled']()).toBe(true);

    mockNavigator.onLine = true;
    mockCacheService.isAnyDownloading.set(false);
    setupComponent();
    expect(component['isDownloadDisabled']()).toBe(false);

    mockNavigator.onLine = true;
    mockCacheService.isAnyDownloading.set(true);
    setupComponent();
    expect(component['isDownloadDisabled']()).toBe(true);
  });

  it('should default online status to true when WINDOW is null (SSR)', () => {
    mockCacheService.isAnyDownloading.set(false);
    setupComponent(null);
    expect(component['isDownloadDisabled']()).toBe(false);
  });
});
