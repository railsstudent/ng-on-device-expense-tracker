import { AI_MODEL_IDS } from '@/core/ai/ai-model.const';
import { AiModelCacheService } from '@/core/ai/ai-model-cache.service';
import { WINDOW } from '@/core/tokens/window.const';
import type { Expense } from '@/shared/interfaces/expense.interface';
import { HttpClient } from '@angular/common/http';
import '@angular/compiler';
import { TestBed } from '@angular/core/testing';
import { FilesetResolver, UniversalEmbedder } from '@mediapipe/tasks-retrieval';
import { of } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ExpenseEmbeddingService } from './expense-embedding.service';

vi.mock('@mediapipe/tasks-retrieval', () => ({
  FilesetResolver: {
    forRetrievalTasks: vi.fn(),
  },
  UniversalEmbedder: {
    createFromOptions: vi.fn(),
    cosineSimilarity: vi.fn(),
  },
}));

const SAMPLE_EXPENSES: Expense[] = [
  { id: 1, merchantName: 'Starbucks', category: 'dining', amount: 6.5, transactionDate: '2026-11-01' },
  { id: 2, merchantName: 'Starbucks', category: 'dining', amount: 5.25, transactionDate: '2026-11-02' },
  { id: 3, merchantName: 'Whole Foods', category: 'groceries', amount: 78.4, transactionDate: '2026-11-03' },
  { id: 4, merchantName: 'Blue Bottle', category: 'dining', amount: 7.0, transactionDate: '2026-11-04' },
];

describe('ExpenseEmbeddingService', () => {
  let mockEmbedder: {
    embedText: ReturnType<typeof vi.fn>;
    close: ReturnType<typeof vi.fn>;
  };
  let mockCacheService: {
    getModelUrl: ReturnType<typeof vi.fn>;
  };
  let mockHttpClient: {
    get: ReturnType<typeof vi.fn>;
  };
  let mockWindow: Partial<Window>;

  beforeEach(() => {
    vi.clearAllMocks();

    mockEmbedder = {
      embedText: vi.fn().mockImplementation((text: string) =>
        Promise.resolve({
          embeddings: [{ floatEmbedding: [text.length], headIndex: 0, headName: text }],
        }),
      ),
      close: vi.fn(),
    };

    mockCacheService = {
      getModelUrl: vi.fn().mockResolvedValue('blob:http://localhost/expense-embedder'),
    };

    mockHttpClient = {
      get: vi.fn().mockReturnValue(of(new ArrayBuffer(8))),
    };

    mockWindow = {
      navigator: { gpu: {} } as unknown as Navigator,
      document: { baseURI: 'https://railsstudent.github.io/ng-on-device-expense-tracker/' } as Document,
    };

    vi.mocked(FilesetResolver.forRetrievalTasks).mockResolvedValue({} as never);
    vi.mocked(UniversalEmbedder.createFromOptions).mockResolvedValue(mockEmbedder as never);
    vi.mocked(UniversalEmbedder.cosineSimilarity).mockImplementation((_query, expense) => {
      if (expense.headName === 'Blue Bottle') {
        return 0.92;
      }
      if (expense.headName === 'Starbucks') {
        return 0.85;
      }
      return 0.1;
    });
  });

  function createService(customWindow: unknown = mockWindow): ExpenseEmbeddingService {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        ExpenseEmbeddingService,
        { provide: AiModelCacheService, useValue: mockCacheService },
        { provide: HttpClient, useValue: mockHttpClient },
        { provide: WINDOW, useValue: customWindow },
      ],
    });
    return TestBed.inject(ExpenseEmbeddingService);
  }

  describe('Retrieval & Ranking Seam', () => {
    it('should initialize UniversalEmbedder and filter by threshold', async () => {
      const service = createService();

      const result = await service.findRelevantExpenses(['coffee spending'], SAMPLE_EXPENSES);

      expect(mockCacheService.getModelUrl).toHaveBeenCalledWith(AI_MODEL_IDS.EXPENSE_EMBEDDER);
      expect(mockHttpClient.get).toHaveBeenCalledWith('blob:http://localhost/expense-embedder', {
        responseType: 'arraybuffer',
      });
      expect(FilesetResolver.forRetrievalTasks).toHaveBeenCalledWith(
        'https://railsstudent.github.io/ng-on-device-expense-tracker/wasm-retrieval',
      );
      expect(UniversalEmbedder.createFromOptions).toHaveBeenCalledWith(expect.anything(), {
        baseOptions: {
          modelAssetBuffer: expect.any(Uint8Array),
          delegate: 'GPU',
        },
      });
      expect(result.map((e) => e.id)).toEqual([1, 2, 4]);
    });

    it('should return all matching expenses above threshold without a topK cap', async () => {
      const manyExpenses: Expense[] = Array.from({ length: 18 }, (_, index) => ({
        id: index + 1,
        merchantName: `Cafe ${index + 1}`,
        category: 'dining',
        amount: 5,
        transactionDate: '2026-11-01',
      }));
      vi.mocked(UniversalEmbedder.cosineSimilarity).mockImplementation((_query, expense) => {
        const match = /Cafe (\d+)/.exec(expense.headName);
        return match ? 0.78 + Number(match[1]) * 0.01 : 0;
      });
      const service = createService();

      const result = await service.findRelevantExpenses(['coffee'], manyExpenses);

      expect(result).toHaveLength(18);
      expect(result[0]?.id).toBe(1);
      expect(result[17]?.id).toBe(18);
    });

    it('should match 4+ word merchantName when a 3-word sliding window meets the threshold', async () => {
      const longExpenses: Expense[] = [
        {
          id: 10,
          merchantName: 'Central Airport Bus ride',
          category: 'travel',
          amount: 4.5,
          transactionDate: '2026-11-05',
        },
        {
          id: 11,
          merchantName: 'City Center Hotel Shuttle',
          category: 'travel',
          amount: 30,
          transactionDate: '2026-11-06',
        },
      ];
      vi.mocked(UniversalEmbedder.cosineSimilarity).mockImplementation((_query, expense) => {
        if (expense.headName === 'Airport Bus ride') {
          return 0.88;
        }
        return 0.1;
      });
      const service = createService();

      const result = await service.findRelevantExpenses(['Bus ride'], longExpenses);

      expect(result.map((e) => e.id)).toEqual([10]);
      expect(mockEmbedder.embedText).toHaveBeenCalledWith('Central Airport Bus');
      expect(mockEmbedder.embedText).toHaveBeenCalledWith('Airport Bus ride');
    });

    it('should skip empty expenseText and stop evaluating remaining windows once an expense matches', async () => {
      const expenses: Expense[] = [
        {
          id: 20,
          merchantName: '   ',
          category: '  ' as Expense['category'],
          amount: 1,
          transactionDate: '2026-11-05',
        },
        {
          id: 21,
          merchantName: 'Bus ride to Central Airport',
          category: 'travel',
          amount: 12,
          transactionDate: '2026-11-06',
        },
      ];
      vi.mocked(UniversalEmbedder.cosineSimilarity).mockImplementation((_query, expense) =>
        expense.headName === 'Bus ride to' ? 0.9 : 0.1,
      );
      const service = createService();

      const result = await service.findRelevantExpenses(['Bus ride'], expenses);

      expect(result.map((e) => e.id)).toEqual([21]);
      expect(mockEmbedder.embedText).not.toHaveBeenCalledWith('');
      expect(mockEmbedder.embedText).not.toHaveBeenCalledWith('ride to Central');
    });

    it('should return the deduplicated union of expenses matching any target in an array', async () => {
      const expenses: Expense[] = [
        { id: 1, merchantName: 'Starbucks', category: 'dining', amount: 6, transactionDate: '2026-11-01' },
        { id: 2, merchantName: 'Metro Bus', category: 'travel', amount: 2.5, transactionDate: '2026-11-02' },
        { id: 3, merchantName: 'Airport Coffee Bus', category: 'travel', amount: 8, transactionDate: '2026-11-03' },
        { id: 4, merchantName: 'Whole Foods', category: 'groceries', amount: 50, transactionDate: '2026-11-04' },
      ];
      vi.mocked(UniversalEmbedder.cosineSimilarity).mockImplementation((query, expense) => {
        if (
          query.headName === 'coffee' &&
          (expense.headName === 'Starbucks' || expense.headName === 'Airport Coffee Bus')
        ) {
          return 0.9;
        }
        if (
          query.headName === 'bus' &&
          (expense.headName === 'Metro Bus' || expense.headName === 'Airport Coffee Bus')
        ) {
          return 0.86;
        }
        return 0.1;
      });
      const service = createService();

      const result = await service.findRelevantExpenses(['coffee', 'bus'], expenses);

      expect(result.map((e) => e.id)).toEqual([1, 2, 3]);
    });

    it('should return matching expenses when one target matches and another does not', async () => {
      vi.mocked(UniversalEmbedder.cosineSimilarity).mockImplementation((query, expense) => {
        if (query.headName === 'coffee' && expense.headName === 'Starbucks') {
          return 0.9;
        }
        return 0.1;
      });
      const service = createService();

      const result = await service.findRelevantExpenses(['coffee', 'unmatched'], SAMPLE_EXPENSES);

      expect(result.map((e) => e.id)).toEqual([1, 2]);
    });
  });

  describe('Fallback & Input Guard Seam', () => {
    it('should return [] without initializing when targets are blank/empty or expenses list is empty', async () => {
      const service = createService();

      await expect(service.findRelevantExpenses(['   '], SAMPLE_EXPENSES)).resolves.toEqual([]);
      await expect(service.findRelevantExpenses([], SAMPLE_EXPENSES)).resolves.toEqual([]);
      await expect(service.findRelevantExpenses(['   ', ''], SAMPLE_EXPENSES)).resolves.toEqual([]);
      await expect(service.findRelevantExpenses(['coffee'], [])).resolves.toEqual([]);
      expect(UniversalEmbedder.createFromOptions).not.toHaveBeenCalled();
    });

    it('should return [] when WebGPU is unavailable for .litertlm or model is uncached', async () => {
      const noGpuService = createService({ navigator: {} });
      await expect(noGpuService.findRelevantExpenses(['coffee'], SAMPLE_EXPENSES)).resolves.toEqual([]);
      expect(UniversalEmbedder.createFromOptions).not.toHaveBeenCalled();

      mockCacheService.getModelUrl.mockResolvedValueOnce(null);
      const uncachedService = createService();
      await expect(uncachedService.findRelevantExpenses(['coffee'], SAMPLE_EXPENSES)).resolves.toEqual([]);
      expect(UniversalEmbedder.createFromOptions).not.toHaveBeenCalled();
    });

    it('should return [] gracefully when embedText throws', async () => {
      const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
      mockEmbedder.embedText.mockRejectedValueOnce(new Error('WASM error'));
      const service = createService();

      await expect(service.findRelevantExpenses(['coffee'], SAMPLE_EXPENSES)).resolves.toEqual([]);
      expect(consoleErrorSpy).toHaveBeenCalled();
      consoleErrorSpy.mockRestore();
    });
  });

  describe('Lifecycle & Deferred Cleanup Seam', () => {
    it('should reuse one UniversalEmbedder across queries and close it on DestroyRef.onDestroy', async () => {
      const service = createService();

      await service.findRelevantExpenses(['coffee'], SAMPLE_EXPENSES);
      await service.findRelevantExpenses(['groceries'], SAMPLE_EXPENSES);

      expect(mockCacheService.getModelUrl).toHaveBeenCalledTimes(1);
      expect(UniversalEmbedder.createFromOptions).toHaveBeenCalledTimes(1);
      expect(mockEmbedder.close).not.toHaveBeenCalled();

      TestBed.resetTestingModule();
      await Promise.resolve();

      expect(mockEmbedder.close).toHaveBeenCalledTimes(1);
    });

    it('should defer closing UniversalEmbedder until an in-flight findRelevantExpenses finishes', async () => {
      let resolveEmbed: ((value: unknown) => void) | undefined;
      mockEmbedder.embedText.mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveEmbed = resolve;
          }),
      );
      const service = createService();

      const searchPromise = service.findRelevantExpenses(['coffee'], SAMPLE_EXPENSES);
      await vi.waitFor(() => {
        expect(mockEmbedder.embedText).toHaveBeenCalledTimes(1);
      });

      TestBed.resetTestingModule();
      await Promise.resolve();
      expect(mockEmbedder.close).not.toHaveBeenCalled();

      resolveEmbed?.({ embeddings: [{ floatEmbedding: [1], headIndex: 0, headName: 'coffee' }] });
      const result = await searchPromise;
      expect(result.map((e) => e.id)).toEqual([1, 2, 4]);
      expect(mockEmbedder.close).toHaveBeenCalledTimes(1);
    });
  });
});
