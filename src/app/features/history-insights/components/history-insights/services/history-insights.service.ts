import { InsightService } from '@/core/insights/insight.service';
import type { Expense } from '@/shared/interfaces/expense.interface';
import type { InsightsResponse } from '@/core/insights/insights-response.interface';
import { inject, injectAsync, Service } from '@angular/core';

@Service()
export class HistoryInsightsService {
  readonly #insightService = inject(InsightService);
  readonly #getDbService = injectAsync(() => import('@/core/db/database.service').then((m) => m.DatabaseService));
  readonly #searchTargetServiceAsync = injectAsync(() =>
    import('@/core/insights/search-target.service').then((m) => m.SearchTargetService),
  );
  readonly #expenseEmbeddingServiceAsync = injectAsync(() =>
    import('@/core/embedding/expense-embedding.service').then((m) => m.ExpenseEmbeddingService),
  );

  // Directly reference already-read-only signals to simplify the reactive graph and keep core engine hidden
  readonly aiStatus = this.#insightService.status;
  readonly aiError = this.#insightService.error;

  /**
   * Stateless database loader: queries expenses by date range and returns a raw Promise list.
   */
  async loadExpenses(startDate: string, endDate: string): Promise<Expense[]> {
    const db = await this.#getDbService();
    return db.selectByDateRange(startDate, endDate);
  }

  /**
   * Stateless deletion execution: deletes a database record by id.
   */
  async deleteExpense(id: number): Promise<void> {
    const db = await this.#getDbService();
    return db.delete(id);
  }

  async findRelevantExpenses(query: string, expenses: Expense[]): Promise<Expense[]> {
    const trimmedQuery = query.trim();
    if (!trimmedQuery) {
      return [];
    }
    await this.#insightService.releaseConversation();
    const searchTargetService = await this.#searchTargetServiceAsync();
    const searchTargets = await searchTargetService.extractSearchTarget(trimmedQuery);
    if (!searchTargets || searchTargets.length === 0) {
      return [];
    }
    const expenseEmbeddingService = await this.#expenseEmbeddingServiceAsync();
    return expenseEmbeddingService.findRelevantExpenses(searchTargets, expenses);
  }

  /**
   * Stateless AI adapter: returns the insight generator stream from the engine.
   */
  streamInsights(query: string, expenses: Expense[]): AsyncGenerator<InsightsResponse> {
    return this.#insightService.streamInsights(query.trim(), expenses);
  }
}
