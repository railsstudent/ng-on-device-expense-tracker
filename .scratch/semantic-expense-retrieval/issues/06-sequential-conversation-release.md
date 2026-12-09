# 06: Sequential Conversation Release on Single Gemma Engine

**What to build:** Ensure only one LiteRT-LM `Conversation` exists on the shared `GemmaEngineService` `Engine` at a time by adding `InsightService.releaseConversation()` and calling it in `HistoryInsightsService.findRelevantExpenses` before `SearchTargetService.extractSearchTarget` runs.

**Blocked by:** `.scratch/semantic-expense-retrieval/issues/05-gemma-target-extraction-and-uncapped-retrieval.md`.

**Status:** done

## Implementation Details for Engineers

1. **`InsightService` (`src/app/core/insights/insight.service.ts`):**
   - Add `async releaseConversation(): Promise<void>`:
     - Await `safeDeleteConversation(this.#conversation)`.
     - Call `this.resetSession()` so `#conversation`, `#lastPrimedExpenses`, and `#turnsCount` are cleared (preserving `#previousQueries` for context continuity).

2. **`HistoryInsightsService` (`src/app/features/history-insights/components/history-insights/services/history-insights.service.ts`):**
   - In `findRelevantExpenses(query: string, expenses: Expense[])`:
     - After the `if (!trimmedQuery) { return []; }` guard, call `await this.#insightService.releaseConversation();` **before** `searchTargetService.extractSearchTarget(trimmedQuery)`.

3. **Unit Tests:**
   - `src/app/core/insights/insight.service.spec.ts`: verify `releaseConversation()` deletes the active `Conversation` and forces the next `streamInsights` call to re-prime a fresh `Conversation`.
   - `src/app/features/history-insights/components/history-insights/services/history-insights.service.spec.ts`: add `releaseConversation` to `mockInsightService` and verify it is called before `extractSearchTarget` on non-blank queries and not called on blank queries.

## Acceptance Criteria

- [x] `InsightService.releaseConversation()` deletes the active `#conversation` and resets session state.
- [x] `HistoryInsightsService.findRelevantExpenses` calls `releaseConversation()` before `SearchTargetService.extractSearchTarget` (and skips it for blank queries).
- [x] Unit tests in `insight.service.spec.ts` and `history-insights.service.spec.ts` pass.
- [x] Related ADR: [ADR 0019](../../../docs/adr/0019-single-engine-sequential-conversation-lifecycle.md).

## Comments
