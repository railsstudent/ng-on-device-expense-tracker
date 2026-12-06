import '@angular/compiler';
import { TestBed } from '@angular/core/testing';
import type { WritableSignal } from '@angular/core';
import { signal } from '@angular/core';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AI_MODEL_IDS } from '@/core/consts/ai-model.const';
import { WINDOW } from '@/core/consts/window.const';
import type { AiModelCacheItem } from '@/core/services/ai/ai-model-cache-item.interface';
import { AiModelCacheService } from '@/core/services/ai/ai-model-cache.service';
import { ModelDownloaderService } from './model-downloader.service';

describe('ModelDownloaderService', () => {
  let mockCacheService: {
    models: WritableSignal<AiModelCacheItem[]>;
    allCached: WritableSignal<boolean>;
    isAnyDownloading: WritableSignal<boolean>;
    hasAnyError: WritableSignal<boolean>;
    downloadAllModels: ReturnType<typeof vi.fn>;
  };
  let mockNavigator: { onLine: boolean };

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
  });

  function createService(): ModelDownloaderService {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        ModelDownloaderService,
        { provide: AiModelCacheService, useValue: mockCacheService },
        { provide: WINDOW, useValue: { navigator: mockNavigator } },
      ],
    });
    return TestBed.inject(ModelDownloaderService);
  }

  describe('Connectivity State Seam', () => {
    it('should compute isOnline correctly based on injected WINDOW navigator', () => {
      mockNavigator.onLine = true;
      const serviceOnline = createService();
      expect(serviceOnline.isOnline()).toBe(true);

      mockNavigator.onLine = false;
      const serviceOffline = createService();
      expect(serviceOffline.isOnline()).toBe(false);
    });

    it('should default isOnline to true when WINDOW is null (SSR)', () => {
      TestBed.resetTestingModule();
      TestBed.configureTestingModule({
        providers: [
          ModelDownloaderService,
          { provide: AiModelCacheService, useValue: mockCacheService },
          { provide: WINDOW, useValue: null },
        ],
      });
      const service = TestBed.inject(ModelDownloaderService);
      expect(service.isOnline()).toBe(true);
    });
  });

  describe('Multi-Model Caching State Seams', () => {
    it('should expose models, isAllCached, isDownloading, and hasError from cache service', () => {
      const service = createService();
      expect(service.models()).toHaveLength(2);
      expect(service.isAllCached()).toBe(false);
      expect(service.isDownloading()).toBe(false);
      expect(service.hasError()).toBe(false);

      mockCacheService.isAnyDownloading.set(true);
      expect(service.isDownloading()).toBe(true);

      mockCacheService.hasAnyError.set(true);
      expect(service.hasError()).toBe(true);

      mockCacheService.allCached.set(true);
      expect(service.isAllCached()).toBe(true);
    });
  });

  describe('Button Disable Logical Seam', () => {
    it('should disable download button when offline and not all models are cached', () => {
      mockNavigator.onLine = false;
      mockCacheService.allCached.set(false);
      const service = createService();
      expect(service.isDownloadDisabled()).toBe(true);
    });

    it('should enable download button when online and not all models are cached', () => {
      mockNavigator.onLine = true;
      mockCacheService.allCached.set(false);
      const service = createService();
      expect(service.isDownloadDisabled()).toBe(false);
    });

    it('should enable download button when offline but all models are already cached', () => {
      mockNavigator.onLine = false;
      mockCacheService.allCached.set(true);
      const service = createService();
      expect(service.isDownloadDisabled()).toBe(false);
    });
  });

  describe('Action Delegation Seam', () => {
    it('should delegate downloadAllModels requests directly to underlying cache layer', async () => {
      const service = createService();
      await service.downloadAllModels();
      expect(mockCacheService.downloadAllModels).toHaveBeenCalledTimes(1);
    });
  });
});
