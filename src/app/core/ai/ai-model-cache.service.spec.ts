import FileProxyCache from '@/assets/FileProxyCache.min.js';
import { AiModelCacheService } from '@/core/ai/ai-model-cache.service';
import { AI_CACHE_NAME, AI_MODEL_IDS, AI_MODEL_URLS } from '@/core/ai/ai-model.const';
import { WINDOW } from '@/core/tokens/window.const';
import '@angular/compiler';
import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';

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
    mockWindow = {
      caches: mockCacheStorage as unknown as CacheStorage,
    };
  });

  function createService(customWindow: unknown = mockWindow): AiModelCacheService {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [AiModelCacheService, { provide: WINDOW, useValue: customWindow }],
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
      expect(service.models()).toEqual(
        Object.values(AI_MODEL_IDS).map((id) => ({
          id,
          state: { status: 'not-downloaded', progress: 0 },
        })),
      );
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
        { id: AI_MODEL_IDS.EXPENSE_EMBEDDER, state: { status: 'not-downloaded', progress: 0 } },
      ]);
    });
  });

  describe('Parallel downloadAllModels & Partial Failure Seam', () => {
    it('should download all models in parallel and mark allCached true on success', async () => {
      const service = createService();
      loadFromURLSpy.mockImplementation((url: string) => Promise.resolve(`blob:${url}`));

      await service.downloadAllModels();

      expect(service.allCached()).toBe(true);
      expect(loadFromURLSpy).toHaveBeenCalledTimes(new Set(Object.values(AI_MODEL_URLS)).size);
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
        { id: AI_MODEL_IDS.EXPENSE_EMBEDDER, state: { status: 'error', progress: 0 } },
      ]);

      // Retry should skip gemma-4 and only download un-cached models
      loadFromURLSpy.mockClear();
      loadFromURLSpy.mockImplementation((url: string) => Promise.resolve(`blob:${url}`));

      await service.downloadAllModels();

      expect(loadFromURLSpy).toHaveBeenCalledTimes(1);
      expect(loadFromURLSpy).toHaveBeenCalledWith(AI_MODEL_URLS[AI_MODEL_IDS.EMBEDDING_GEMMA_2], expect.any(Function));
      expect(service.allCached()).toBe(true);
      expect(service.hasAnyError()).toBe(false);
    });
  });

  describe('Shared URL Blob Caching Seam', () => {
    it('should return the same cached blob URL for models sharing a URL without reloading', async () => {
      mockCache.match.mockResolvedValue({ text: () => Promise.resolve('4') });

      const service = createService();
      loadFromURLSpy.mockResolvedValue('blob:shared-embedding');

      const firstUrl = await service.getModelUrl(AI_MODEL_IDS.EMBEDDING_GEMMA_2);
      const secondUrl = await service.getModelUrl(AI_MODEL_IDS.EXPENSE_EMBEDDER);

      expect(firstUrl).toBe('blob:shared-embedding');
      expect(secondUrl).toBe('blob:shared-embedding');
      expect(loadFromURLSpy).toHaveBeenCalledTimes(1);
    });

    it('should not cache an empty blob URL when FileProxyCache returns an empty string', async () => {
      mockCache.match.mockResolvedValue({ text: () => Promise.resolve('4') });

      const service = createService();
      loadFromURLSpy.mockResolvedValueOnce('').mockResolvedValueOnce('blob:recovered');

      await expect(service.getModelUrl(AI_MODEL_IDS.EMBEDDING_GEMMA_2)).resolves.toBeNull();
      await expect(service.getModelUrl(AI_MODEL_IDS.EMBEDDING_GEMMA_2)).resolves.toBe('blob:recovered');
      expect(loadFromURLSpy).toHaveBeenCalledTimes(2);
    });
  });

  describe('Download Progress & Shared-URL Sync Seam', () => {
    it('should update isAnyDownloading and sync progress across models sharing a URL', async () => {
      const service = createService();
      const resolvers = new Map<string, (value: string) => void>();
      const progressCallbacks = new Map<string, (text: string) => void>();

      loadFromURLSpy.mockImplementation((url: string, onProgress?: (text: string) => void) => {
        if (onProgress) {
          progressCallbacks.set(url, onProgress);
        }
        return new Promise<string>((resolve) => {
          resolvers.set(url, resolve);
        });
      });

      const downloadPromise = service.downloadAllModels();
      await vi.waitFor(() => expect(service.isAnyDownloading()).toBe(true));

      const sharedUrl = AI_MODEL_URLS[AI_MODEL_IDS.EMBEDDING_GEMMA_2];
      progressCallbacks.get(sharedUrl)?.('Downloading 42.5%');

      const embeddingState = service.models().find((m) => m.id === AI_MODEL_IDS.EMBEDDING_GEMMA_2)?.state;
      const expenseEmbedderState = service.models().find((m) => m.id === AI_MODEL_IDS.EXPENSE_EMBEDDER)?.state;

      expect(embeddingState).toEqual({ status: 'downloading', progress: 42 });
      expect(expenseEmbedderState).toEqual({ status: 'downloading', progress: 42 });

      resolvers.get(AI_MODEL_URLS[AI_MODEL_IDS.GEMMA_4])?.('blob:gemma-4');
      resolvers.get(sharedUrl)?.('blob:shared-embedding');
      await downloadPromise;

      expect(service.isAnyDownloading()).toBe(false);
      expect(service.allCached()).toBe(true);
    });
  });

  describe('SSR & Unavailable Cache Storage Seam', () => {
    it('should skip cache setup in SSR when WINDOW is null', async () => {
      const service = createService(null);

      await expect(service.getModelUrl(AI_MODEL_IDS.GEMMA_4)).resolves.toBeNull();
      expect(setCacheNameSpy).not.toHaveBeenCalled();
      expect(service.allCached()).toBe(false);
    });

    it('should reject downloadAllModels and return null from getModelUrl when Cache Storage is unsupported', async () => {
      const service = createService({});

      await expect(service.getModelUrl(AI_MODEL_IDS.GEMMA_4)).resolves.toBeNull();
      await expect(service.downloadAllModels()).rejects.toThrow('Cache Storage is not supported in this environment.');
    });

    it('should degrade gracefully when startup cache inspection fails or getModelUrl throws', async () => {
      mockCacheStorage.open.mockRejectedValueOnce(new Error('Storage unavailable'));
      const erroredStartupService = createService();
      await expect(erroredStartupService.getModelUrl(AI_MODEL_IDS.GEMMA_4)).resolves.toBeNull();

      mockCacheStorage.open.mockResolvedValue(mockCache);
      mockCache.match.mockResolvedValue({ text: () => Promise.resolve('4') });
      const cachedService = createService();
      loadFromURLSpy.mockRejectedValueOnce(new Error('Blob read failed'));

      await expect(cachedService.getModelUrl(AI_MODEL_IDS.GEMMA_4)).resolves.toBeNull();
    });
  });

  describe('SHA-256 Cache Key Seam', () => {
    it('should look up cache metadata by SHA-256 hex digest when crypto.subtle is available', async () => {
      const digestSpy = vi.fn().mockResolvedValue(new Uint8Array([0x0a, 0xff]).buffer);
      const windowWithCrypto = {
        ...mockWindow,
        crypto: { subtle: { digest: digestSpy } },
      };

      mockCache.match.mockImplementation((key: string) => {
        if (key === '0aff') {
          return Promise.resolve({ text: () => Promise.resolve('2') });
        }
        return Promise.resolve(undefined);
      });

      const service = createService(windowWithCrypto);
      loadFromURLSpy.mockResolvedValue('blob:hashed-model');

      await expect(service.getModelUrl(AI_MODEL_IDS.GEMMA_4)).resolves.toBe('blob:hashed-model');
      expect(digestSpy).toHaveBeenCalled();
      expect(mockCache.match).toHaveBeenCalledWith('0aff');
    });
  });
});
