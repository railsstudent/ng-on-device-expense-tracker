# 03: Wire Semantic Retrieval into `HistoryInsightsService` & `HistoryInsightsComponent`

**What to build:** Connect `ExpenseEmbeddingService` to `HistoryInsightsService` and `HistoryInsightsComponent` so clicking Ask Gemma retrieves the **Relevant Expense Subset**, updates `highlightedExpenseIds`, and sends either the matched subset or **Fallback Context** (all loaded `expenses`) to `InsightService.streamInsights`.

**Blocked by:** `.scratch/semantic-expense-retrieval/issues/01-expense-embedding-service.md`.

**Status:** open

## Implementation Details for Engineers

1. **Facade Adapter (`src/app/features/history-insights/components/history-insights/services/history-insights.service.ts`):**
   - Lazy-inject `ExpenseEmbeddingService` using `injectAsync`:
     ```ts
     readonly #getEmbeddingService = injectAsync(
       () => import('@/core/embedding/expense-embedding.service').then((m) => m.ExpenseEmbeddingService),
       { prefetch: onIdle },
     );
     ```
   - Add `async findRelevantExpenses(query: string, expenses: Expense[]): Promise<Expense[]>`:
     - Await `this.#getEmbeddingService()` and delegate to `embeddingService.findRelevantExpenses(query, expenses)`.

2. **Component State & Lifecycle (`src/app/features/history-insights/components/history-insights/history-insights.component.ts`):**
   - Add local presentation signal:
     ```ts
     readonly highlightedExpenseIds = signal<ReadonlySet<number>>(new Set());
     ```
   - In `onSearch(criteria)`: clear `this.highlightedExpenseIds.set(new Set())` alongside resetting `streamingResponse`.
   - In `onDeleteConfirmed()`: if `this.highlightedExpenseIds().has(expense.id)`, create a new `Set` without `expense.id` and update `highlightedExpenseIds`.
   - In `onAskGemma(query)`:
     1. Clear `this.streamingResponse.set({ insights: [] })` and `this.highlightedExpenseIds.set(new Set())` immediately.
     2. Await `const matchedExpenses = await this.vm.findRelevantExpenses(trimmed, this.expenses());`.
     3. Derive `matchedIds` from `matchedExpenses` (`new Set(matchedExpenses.map((e) => e.id).filter((id): id is number => id !== undefined))`) and set `this.highlightedExpenseIds.set(matchedIds)`.
     4. Choose `const contextExpenses = matchedExpenses.length > 0 ? matchedExpenses : this.expenses();`.
     5. Pass `contextExpenses` into `this.vm.streamInsights(trimmed, contextExpenses)`.

3. **Template Binding (`src/app/features/history-insights/components/history-insights/history-insights.component.html`):**
   - Bind `[highlightedIds]="highlightedExpenseIds()"` on `<app-history-result-table>`.

4. **Unit Tests:**
   - `history-insights.service.spec.ts`: verify `findRelevantExpenses` lazy-loads `ExpenseEmbeddingService` and delegates arguments/results.
   - `history-insights.component.spec.ts`: verify `onAskGemma` highlights `matchedIds` and sends `matchedExpenses` when matches > 0; falls back to full `expenses()` with empty `highlightedExpenseIds` when 0 match; clears `highlightedExpenseIds` on `onSearch` and next `onAskGemma`; and prunes deleted IDs in `onDeleteConfirmed`.

## Acceptance Criteria

- [ ] `HistoryInsightsService.findRelevantExpenses` lazy-loads `ExpenseEmbeddingService` via `injectAsync(..., { prefetch: onIdle })`.
- [ ] `HistoryInsightsComponent.onAskGemma` sends `matchedExpenses` when > 0 match and **Fallback Context** (`this.expenses()`) when 0 match.
- [ ] `highlightedExpenseIds` is cleared on `onSearch` and new `onAskGemma`, and pruned on `onDeleteConfirmed`.
- [ ] `[highlightedIds]="highlightedExpenseIds()"` is bound on `<app-history-result-table>`.
- [ ] Unit tests in `history-insights.service.spec.ts` and `history-insights.component.spec.ts` pass.

## Comments
