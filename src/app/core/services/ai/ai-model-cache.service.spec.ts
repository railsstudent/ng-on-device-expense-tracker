import '@angular/compiler';
import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import FileProxyCache from '@/assets/FileProxyCache.min.js';
import { AI_CACHE_NAME, AI_MODEL_IDS, AI_MODEL_URLS } from '@/core/consts/ai-model.const';
import { CACHE_STORAGE, WINDOW } from '@/core/consts/window.const';
import { AiModelCacheService } from '@/core/services/ai/ai-model-cache.service';

describe('AiModelCacheService', () => {
  let mockCache: {
    match: ReturnType<typeof vi.fn>;
  };
  let mockCacheStorage: {
    open: ReturnType<typeof vi.fn>;
  };
  let mockWindow: Partial<Window>;
  let setCacheNameSpy: ReturnType<typeof vi.spyOn>;
  let loadFromURLSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    vi.restoreAllMocks();
    setCacheNameSpy = vi.spyOn(FileProxyCache, 'setCacheName').mockImplementation(() => undefined);
    loadFromURLSpy = vi.spyOn(FileProxyCache, 'loadFromURL').mockResolvedValue('');

    mockCache = {
      match: vi.fn().mockResolvedValue(undefined),
    };
    mockCacheStorage = {
      open: vi.fn().mockResolvedValue(mockCache),
    };
    mockWindow = {};
  });

  function createService(
    customCacheStorage: unknown = mockCacheStorage,
    customWindow: unknown = mockWindow,
  ): AiModelCacheService {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        AiModelCacheService,
        { provide: CACHE_STORAGE, useValue: customCacheStorage },
        { provide: WINDOW, useValue: customWindow },
      ],
    });
    return TestBed.inject(AiModelCacheService);
  }

  describe('Startup Cache Inspection Seam', () => {
    it('should initialize all models as not-downloaded when cache storage has no entries', async () => {
      const service = createService();
      await expect(service.getModelUrl(AI_MODEL_IDS.GEMMA_4)).resolves.toBeNull();

      expect(setCacheNameSpy).toHaveBeenCalledWith(AI_CACHE_NAME);
      expect(service.allCached()).toBe(false);
      expect(service.isAnyDownloading()).toBe(false);
      expect(service.hasAnyError()).toBe(false);
      expect(service.models()).toEqual([
        { id: AI_MODEL_IDS.GEMMA_4, state: { status: 'not-downloaded', progress: 0 } },
        { id: AI_MODEL_IDS.EMBEDDING_GEMMA_2, state: { status: 'not-downloaded', progress: 0 } },
      ]);
    });

    it('should mark individual models as cached on startup when their shard metadata exists', async () => {
      mockCache.match.mockImplementation((key: string) => {
        if (key === AI_MODEL_IDS.GEMMA_4) {
          return Promise.resolve({ text: () => Promise.resolve('4') });
        }
        return Promise.resolve(undefined);
      });

      const service = createService();
      loadFromURLSpy.mockResolvedValue('blob:gemma-4');

      const gemmaUrl = await service.getModelUrl(AI_MODEL_IDS.GEMMA_4);
      const embeddingUrl = await service.getModelUrl(AI_MODEL_IDS.EMBEDDING_GEMMA_2);

      expect(gemmaUrl).toBe('blob:gemma-4');
      expect(embeddingUrl).toBeNull();
      expect(service.allCached()).toBe(false);
      expect(service.models()).toEqual([
        { id: AI_MODEL_IDS.GEMMA_4, state: { status: 'cached', progress: 100 } },
        { id: AI_MODEL_IDS.EMBEDDING_GEMMA_2, state: { status: 'not-downloaded', progress: 0 } },
      ]);
    });
  });

  describe('Per-Model Download & Null-Guard Seam', () => {
    it('should download a requested model by ID, track progress, and transition to cached', async () => {
      const service = createService();

      loadFromURLSpy.mockImplementation((_url: string, onProgress?: (msg: string) => void) => {
        onProgress?.('Loading file: 45%');
        expect(service.isAnyDownloading()).toBe(true);
        expect(service.models()[1].state).toEqual({ status: 'downloading', progress: 45 });
        return Promise.resolve('blob:embedding-gemma-2');
      });

      const url = await service.downloadModel(AI_MODEL_IDS.EMBEDDING_GEMMA_2);

      expect(url).toBe('blob:embedding-gemma-2');
      expect(loadFromURLSpy).toHaveBeenCalledWith(AI_MODEL_URLS[AI_MODEL_IDS.EMBEDDING_GEMMA_2], expect.any(Function));
      expect(service.models()).toEqual([
        { id: AI_MODEL_IDS.GEMMA_4, state: { status: 'not-downloaded', progress: 0 } },
        { id: AI_MODEL_IDS.EMBEDDING_GEMMA_2, state: { status: 'cached', progress: 100 } },
      ]);
    });

    it('should throw and set only the failed model to error when FileProxyCache returns null', async () => {
      const service = createService();
      loadFromURLSpy.mockResolvedValue(null as unknown as string);

      await expect(service.downloadModel(AI_MODEL_IDS.EMBEDDING_GEMMA_2)).rejects.toThrow(
        'Failed to download and cache model "embedding-gemma-2".',
      );

      expect(service.hasAnyError()).toBe(true);
      expect(service.models()).toEqual([
        { id: AI_MODEL_IDS.GEMMA_4, state: { status: 'not-downloaded', progress: 0 } },
        { id: AI_MODEL_IDS.EMBEDDING_GEMMA_2, state: { status: 'error', progress: 0 } },
      ]);
    });
  });

  describe('Parallel downloadAllModels & Partial Failure Seam', () => {
    it('should download all models in parallel and mark allCached true on success', async () => {
      const service = createService();
      loadFromURLSpy.mockImplementation((url: string) => Promise.resolve(`blob:${url}`));

      await service.downloadAllModels();

      expect(service.allCached()).toBe(true);
      expect(loadFromURLSpy).toHaveBeenCalledTimes(2);
    });

    it('should preserve cached models on partial failure and only retry un-cached models', async () => {
      const service = createService();

      loadFromURLSpy.mockImplementation((url: string) => {
        if (url === AI_MODEL_URLS[AI_MODEL_IDS.GEMMA_4]) {
          return Promise.resolve('blob:gemma-4');
        }
        return Promise.resolve(null as unknown as string);
      });

      await expect(service.downloadAllModels()).rejects.toThrow(
        'Failed to download and cache model "embedding-gemma-2".',
      );

      expect(service.models()).toEqual([
        { id: AI_MODEL_IDS.GEMMA_4, state: { status: 'cached', progress: 100 } },
        { id: AI_MODEL_IDS.EMBEDDING_GEMMA_2, state: { status: 'error', progress: 0 } },
      ]);

      // Retry should skip gemma-4 and only download embedding-gemma-2
      loadFromURLSpy.mockClear();
      loadFromURLSpy.mockResolvedValue('blob:embedding-gemma-2');

      await service.downloadAllModels();

      expect(loadFromURLSpy).toHaveBeenCalledTimes(1);
      expect(loadFromURLSpy).toHaveBeenCalledWith(AI_MODEL_URLS[AI_MODEL_IDS.EMBEDDING_GEMMA_2], expect.any(Function));
      expect(service.allCached()).toBe(true);
      expect(service.hasAnyError()).toBe(false);
    });
  });
});
