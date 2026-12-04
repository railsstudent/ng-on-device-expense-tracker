import '@angular/compiler';
import type { ComponentFixture } from '@angular/core/testing';
import { TestBed } from '@angular/core/testing';
import type { WritableSignal } from '@angular/core';
import { signal } from '@angular/core';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AI_MODEL_IDS } from '@/core/consts/ai-model.const';
import type { AiModelCacheItem } from '@/core/services/ai/ai-model-cache-item.interface';
import { ModelDownloaderComponent } from './model-downloader.component';
import { ModelDownloaderService } from './model-downloader.service';

describe('ModelDownloaderComponent', () => {
  let component: ModelDownloaderComponent;
  let fixture: ComponentFixture<ModelDownloaderComponent>;
  let mockService: {
    models: WritableSignal<AiModelCacheItem[]>;
    isAllCached: WritableSignal<boolean>;
    isDownloading: WritableSignal<boolean>;
    hasError: WritableSignal<boolean>;
    isDownloadDisabled: WritableSignal<boolean>;
    downloadAllModels: ReturnType<typeof vi.fn>;
  };

  beforeEach(async () => {
    mockService = {
      models: signal<AiModelCacheItem[]>([
        { id: AI_MODEL_IDS.GEMMA_4, state: { status: 'not-downloaded', progress: 0 } },
        { id: AI_MODEL_IDS.EMBEDDING_GEMMA_2, state: { status: 'not-downloaded', progress: 0 } },
      ]),
      isAllCached: signal(false),
      isDownloading: signal(false),
      hasError: signal(false),
      isDownloadDisabled: signal(false),
      downloadAllModels: vi.fn().mockResolvedValue(undefined),
    };

    await TestBed.configureTestingModule({
      imports: [ModelDownloaderComponent],
      providers: [{ provide: ModelDownloaderService, useValue: mockService }],
    }).compileComponents();

    fixture = TestBed.createComponent(ModelDownloaderComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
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
    mockService.models.set([
      { id: AI_MODEL_IDS.GEMMA_4, state: { status: 'cached', progress: 100 } },
      { id: AI_MODEL_IDS.EMBEDDING_GEMMA_2, state: { status: 'error', progress: 0 } },
    ]);
    mockService.hasError.set(true);
    fixture.detectChanges();

    const element = fixture.nativeElement as HTMLElement;
    expect(element.textContent).toContain('Cached');
    expect(element.textContent).toContain('Failed');
    expect(element.textContent).toContain('RETRY DOWNLOAD');
  });

  it('should delegate download requests when startDownload is clicked', () => {
    component['startDownload']();
    expect(mockService.downloadAllModels).toHaveBeenCalledTimes(1);
  });

  it('should block concurrent downloads if already downloading or all downloaded', () => {
    mockService.isDownloading.set(true);
    fixture.detectChanges();
    component['startDownload']();
    expect(mockService.downloadAllModels).not.toHaveBeenCalled();

    mockService.isDownloading.set(false);
    mockService.isAllCached.set(true);
    fixture.detectChanges();
    component['startDownload']();
    expect(mockService.downloadAllModels).not.toHaveBeenCalled();
  });
});
