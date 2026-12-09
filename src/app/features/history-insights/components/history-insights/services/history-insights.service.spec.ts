import '@angular/compiler';
import { TestBed } from '@angular/core/testing';
import { describe, beforeEach, it, expect, vi } from 'vitest';
import { HistoryInsightsService } from '@/features/history-insights/components/history-insights/services/history-insights.service';
import { DatabaseService } from '@/core/db/database.service';
import { ExpenseEmbeddingService } from '@/core/embedding/expense-embedding.service';
import { InsightService } from '@/core/insights/insight.service';
import type { InsightsResponse } from '@/core/insights/insights-response.interface';
import type { Expense } from '@/shared/interfaces/expense.interface';

describe('HistoryInsightsService', () => {
  let service: HistoryInsightsService;

  const mockDbService = {
    selectByDateRange: vi
      .fn()
      .mockResolvedValue([
        { id: 1, merchantName: 'Burger King', amount: 15, transactionDate: '2026-08-10', category: 'Dining' },
      ]),
    delete: vi.fn().mockResolvedValue(undefined),
  };

  const mockInsightService = {
    status: vi.fn().mockReturnValue('ready'),
    error: vi.fn().mockReturnValue(null),
    extractSearchTarget: vi.fn().mockResolvedValue('coffee'),
    streamInsights: vi.fn().mockImplementation(async function* () {
      await Promise.resolve();
      yield {
        insights: [{ title: 'Trend Found', message: 'Office spending is higher.', type: 'trend' }],
      } as InsightsResponse;
    }),
  };

  const mockEmbeddingService = {
    findRelevantExpenses: vi.fn().mockResolvedValue([]),
  };

  beforeEach(() => {
    vi.clearAllMocks();
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        HistoryInsightsService,
        { provide: DatabaseService, useValue: mockDbService },
        { provide: InsightService, useValue: mockInsightService },
        { provide: ExpenseEmbeddingService, useValue: mockEmbeddingService },
      ],
    });
    service = TestBed.inject(HistoryInsightsService);
  });

  describe('Async Database Operations (injectAsync)', () => {
    it('should asynchronously resolve DatabaseService and query expenses by date range', async () => {
      const result = await service.loadExpenses('2026-08-01', '2026-08-15');
      expect(mockDbService.selectByDateRange).toHaveBeenCalledWith('2026-08-01', '2026-08-15');
      expect(result.length).toBe(1);
      expect(result[0].merchantName).toBe('Burger King');
    });

    it('should asynchronously resolve DatabaseService and delete record by id', async () => {
      await service.deleteExpense(42);
      expect(mockDbService.delete).toHaveBeenCalledWith(42);
    });

    it('should handle sequential async operations across multiple calls', async () => {
      await service.loadExpenses('2026-08-01', '2026-08-15');
      await service.deleteExpense(1);
      expect(mockDbService.selectByDateRange).toHaveBeenCalledTimes(1);
      expect(mockDbService.delete).toHaveBeenCalledWith(1);
    });
  });

  describe('Stateless AI Stream Delegating', () => {
    it('should delegate streaming insights call to InsightService', async () => {
      const generator = service.streamInsights('show my dining trends', []);
      const streamResults = [];
      for await (const val of generator) {
        streamResults.push(val);
      }

      expect(mockInsightService.streamInsights).toHaveBeenCalledWith('show my dining trends', []);
      expect(streamResults.length).toBe(1);
      expect(streamResults[0].insights[0].title).toBe('Trend Found');
    });
  });

  describe('Semantic Expense Retrieval Delegation (injectAsync)', () => {
    it('should asynchronously resolve ExpenseEmbeddingService and return matched expenses', async () => {
      const expenses: Expense[] = [
        { id: 1, merchantName: 'Starbucks', amount: 6.5, transactionDate: '2026-08-10', category: 'dining' },
        { id: 2, merchantName: 'Whole Foods', amount: 72.0, transactionDate: '2026-08-11', category: 'groceries' },
      ];
      mockInsightService.extractSearchTarget.mockResolvedValueOnce('Bus ride');
      mockEmbeddingService.findRelevantExpenses.mockResolvedValueOnce([expenses[0]]);

      const result = await service.findRelevantExpenses(
        'Find Bus ride expenses and find the costs, high costs, low costs, and frequencies.',
        expenses,
      );

      expect(mockInsightService.extractSearchTarget).toHaveBeenCalledWith(
        'Find Bus ride expenses and find the costs, high costs, low costs, and frequencies.',
      );
      expect(mockEmbeddingService.findRelevantExpenses).toHaveBeenCalledWith('Bus ride', expenses);
      expect(result).toEqual([expenses[0]]);
    });

    it('should return [] without calling ExpenseEmbeddingService when extractSearchTarget returns null', async () => {
      const expenses: Expense[] = [
        { id: 1, merchantName: 'Starbucks', amount: 6.5, transactionDate: '2026-08-10', category: 'dining' },
      ];
      mockInsightService.extractSearchTarget.mockResolvedValueOnce(null);

      const result = await service.findRelevantExpenses('What are my highest costs this month?', expenses);

      expect(mockInsightService.extractSearchTarget).toHaveBeenCalledWith('What are my highest costs this month?');
      expect(mockEmbeddingService.findRelevantExpenses).not.toHaveBeenCalled();
      expect(result).toEqual([]);
    });

    it('should return [] without calling InsightService or ExpenseEmbeddingService for blank queries', async () => {
      const expenses: Expense[] = [
        { id: 1, merchantName: 'Starbucks', amount: 6.5, transactionDate: '2026-08-10', category: 'dining' },
      ];

      const result = await service.findRelevantExpenses('   ', expenses);

      expect(mockInsightService.extractSearchTarget).not.toHaveBeenCalled();
      expect(mockEmbeddingService.findRelevantExpenses).not.toHaveBeenCalled();
      expect(result).toEqual([]);
    });
  });
});
