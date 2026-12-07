import type { InsightsResponse } from '@/core/insights/insights-response.interface';
import { HistoryInsightsChatComponent } from '@/features/history-insights/components/history-insights-chat/history-insights-chat.component';
import { HistoryResultTableComponent } from '@/features/history-insights/components/history-result-table/history-result-table.component';
import { HistorySearchFormComponent } from '@/features/history-insights/components/history-search-form/history-search-form.component';
import type {
  AiChatState,
  DateRangeSearch,
} from '@/features/history-insights/interfaces/history-insights-state.interface';
import type { Expense } from '@/shared/interfaces/expense.interface';
import { ConfirmDialogComponent } from '@/shared/ui/components/confirm-dialog/confirm-dialog.component';
import { WarningIconComponent } from '@/shared/ui/icons/warning-icon.component';
import { CurrencyPipe } from '@angular/common';
import { Component, computed, inject, signal, viewChild } from '@angular/core';
import { HistoryInsightsService } from './services/history-insights.service';

@Component({
  selector: 'app-history-insights',
  imports: [
    HistorySearchFormComponent,
    HistoryResultTableComponent,
    HistoryInsightsChatComponent,
    ConfirmDialogComponent,
    WarningIconComponent,
    CurrencyPipe,
  ],
  templateUrl: './history-insights.component.html',
  styleUrls: ['./history-insights.component.css'],
})
export default class HistoryInsightsComponent {
  // Service Facade (Stateless calculation and API processing)
  protected readonly vm = inject(HistoryInsightsService);

  protected readonly confirmDialog = viewChild(ConfirmDialogComponent);

  // Presentational/View States (Rule 9 Signal Localization)
  readonly expenses = signal<Expense[]>([]);
  readonly hasSearched = signal(false);
  readonly streamingResponse = signal<InsightsResponse>({ insights: [] });
  readonly pendingDeleteExpense = signal<Expense | null>(null);
  readonly highlightedExpenseIds = signal(new Set<number>());

  // Compute reactive AiChatState parameter object (Rule 5 arrow shortcut)
  readonly aiState = computed<AiChatState>(() => ({
    status: this.vm.aiStatus(),
    error: this.vm.aiError() ?? null,
    streamingInsights: this.streamingResponse().insights ?? [],
  }));

  // Derived properties for status checking (Rule 5 arrow shortcut)
  readonly hasExpenses = computed(() => this.expenses().length > 0);

  async onSearch(criteria: DateRangeSearch): Promise<void> {
    try {
      this.highlightedExpenseIds.set(new Set());
      const list = await this.vm.loadExpenses(criteria.startDate, criteria.endDate);
      this.expenses.set(list);
      this.hasSearched.set(true);
      this.streamingResponse.set({ insights: [] });
    } catch (err) {
      console.error('Error loading history records:', err);
    }
  }

  openDeleteConfirmation(expense: Expense): void {
    this.pendingDeleteExpense.set(expense);
    this.confirmDialog()?.open();
  }

  async onDeleteConfirmed(): Promise<void> {
    const expense = this.pendingDeleteExpense();
    if (expense && expense.id !== undefined) {
      try {
        await this.vm.deleteExpense(expense.id);
        const currentList = this.expenses();
        const updatedList = currentList.filter((item) => item.id !== expense.id);
        if (this.highlightedExpenseIds().has(expense.id)) {
          const newHighlightedExpenseIds = new Set([...this.highlightedExpenseIds()].filter((id) => id !== expense.id));
          this.highlightedExpenseIds.set(newHighlightedExpenseIds);
        }
        this.expenses.set(updatedList);
      } catch (err) {
        console.error('Failed to delete expense record:', err);
      } finally {
        this.pendingDeleteExpense.set(null);
      }
    }
  }

  onDeleteCancelled(): void {
    this.pendingDeleteExpense.set(null);
  }

  async onAskGemma(query: string): Promise<void> {
    const trimmed = query.trim();
    if (!trimmed) {
      return;
    }

    // Clear previous insights response immediately before querying
    this.streamingResponse.set({ insights: [] });
    this.highlightedExpenseIds.set(new Set());
    const matchedExpenses = await this.vm.findRelevantExpenses(trimmed, this.expenses());
    const ids = matchedExpenses
      .map((expense) => expense.id)
      .filter((item): item is number => typeof item !== 'undefined');
    this.highlightedExpenseIds.set(new Set(ids));

    try {
      const relevantOrFallbackExpenses = matchedExpenses?.length ? matchedExpenses : this.expenses();
      const generator = this.vm.streamInsights(trimmed, relevantOrFallbackExpenses);
      for await (const response of generator) {
        // Display only the current query's streaming insights response
        this.streamingResponse.set(response);
      }
    } catch (err) {
      console.error('Error consuming Gemma insight stream:', err);
    }
  }
}
