# 05: Gemma 4 Target Extraction & Uncapped Semantic Retrieval

**What to build:** Prevent compound analytical **Queries** (e.g., `"Find Bus ride expenses and find the costs, high costs, low costs, and frequencies."`) from diluting `UniversalEmbedder` scores or truncating matches at 15, by extracting the semantic target via an ephemeral Gemma 4 call in `SearchTargetService` (sharing `insight-response.utils.ts` with `InsightService`), wiring it in `HistoryInsightsService`, and removing `DEFAULT_TOP_K` in `ExpenseEmbeddingService` while keeping `DEFAULT_THRESHOLD = 0.75`.

**Blocked by:** `.scratch/semantic-expense-retrieval/issues/03-history-insights-retrieval-wiring.md`.

**Status:** done

## Implementation Details for Engineers

1. **Gemma 4 Target Extraction & Response Utils (`src/app/core/insights/search-target.service.ts`, `src/app/core/insights/insight-response.utils.ts`, `src/app/core/insights/insight.service.ts`):**
   - Extract shared LiteRT-LM chunk/JSON-repair helpers (`extractChunkText`, `extractMessageText`, `parseSearchTargetResponse`, `processInsightsStream`) into `insight-response.utils.ts`.
   - Create `SearchTargetService` with `async extractSearchTarget(query: string): Promise<string | null>` and a module-private `TARGET_EXTRACTION_PROMPT`:
     - Return `null` immediately when `query.trim()` is empty.
     - Lazily resolve `engineService` via `this.#getEngineService()` and `await engineService.getEngine()`.
     - Create an ephemeral `Conversation` via `engine.createConversation()` (never mutating `this.#conversation` or `this.#state`).
     - Send a concise single-turn prompt instructing Gemma 4 to output raw JSON: `{"target":"<merchant/category/topic phrase>"}` when the **Query** targets specific spending, or `{"target":null}` when it is a broad aggregation with no specific target (e.g., `"What are my highest costs this month?"`).
     - Parse the response using `jsonrepair` + `JSON.parse`:
       - If `parsed?.target` is a non-empty string, return `parsed.target.trim()`.
       - If `parsed?.target === null` or empty string, return `null` (triggers **Fallback Context**).
     - On engine/conversation/parse errors, log a warning and return `query.trim()` so semantic matching still runs as a safe fallback.
     - Always clean up the ephemeral conversation in `finally` via `await this.safeDeleteConversation(tempConversation)`.

   - Also replace `implements OnDestroy` / `async ngOnDestroy()` with `DestroyRef` (`readonly #destroyRef = inject(DestroyRef)` in the constructor calling `this.#destroyRef.onDestroy(...)`): capture `const conversation = this.#conversation`, call `this.resetSession()` and `this.#state.set({ status: 'idle' })` synchronously, and invoke `await this.safeDeleteConversation(conversation)`.

2. **Wire Target Extraction into Facade (`src/app/features/history-insights/components/history-insights/services/history-insights.service.ts`):**
   - In `findRelevantExpenses(query: string, expenses: Expense[])`:
     - Trim `query`; if empty, return `[]`.
     - Lazy-resolve `SearchTargetService` via `injectAsync` and call `const target = await searchTargetService.extractSearchTarget(trimmedQuery);`.
     - If `target === null`, return `[]` immediately (triggers **Fallback Context** without calling `ExpenseEmbeddingService`).
     - Otherwise, await `this.#expenseEmbeddingServiceAsync()` and call `expenseEmbeddingService.findRelevantExpenses(target, expenses)`.

3. **Remove `topK` Cap (`src/app/core/embedding/expense-embedding.service.ts`):**
   - Keep `DEFAULT_THRESHOLD = 0.75`.
   - Remove `DEFAULT_TOP_K = 15` and `.slice(0, DEFAULT_TOP_K)` in `filterSortedRelevantExpenses` so all **Expenses** with `similarity >= DEFAULT_THRESHOLD` are returned in descending similarity order.

4. **Unit Tests:**
   - `src/app/core/insights/search-target.service.spec.ts`: verify `extractSearchTarget` extracts a target string (e.g., `"Bus ride"`), returns `null` for broad queries (`{"target":null}`), falls back to `query.trim()` on malformed JSON or engine error, and always deletes the ephemeral conversation.
   - `src/app/features/history-insights/components/history-insights/services/history-insights.service.spec.ts`: verify `findRelevantExpenses` passes the extracted target from `SearchTargetService` to `ExpenseEmbeddingService` and returns `[]` without loading/calling `ExpenseEmbeddingService` when `extractSearchTarget` returns `null`.
   - `src/app/core/embedding/expense-embedding.service.spec.ts`: update the former `topK (15)` test to verify all 18 matching items above `0.75` are returned without truncation.

## Acceptance Criteria

- [x] `SearchTargetService.extractSearchTarget` extracts the semantic target via an ephemeral `Conversation`, returns `null` for broad queries, falls back to `query.trim()` on error, and always deletes the ephemeral `Conversation`.
- [x] `InsightService` uses `DestroyRef.onDestroy` instead of `async ngOnDestroy()`, and shares `insight-response.utils.ts` with `SearchTargetService`.
- [x] `HistoryInsightsService.findRelevantExpenses` short-circuits to `[]` when `extractSearchTarget` returns `null` and otherwise passes the extracted target to `ExpenseEmbeddingService`.
- [x] `ExpenseEmbeddingService` keeps `DEFAULT_THRESHOLD = 0.75` and returns all qualifying **Expenses** without a `DEFAULT_TOP_K` cap.
- [x] Unit tests in `search-target.service.spec.ts`, `insight.service.spec.ts`, `history-insights.service.spec.ts`, and `expense-embedding.service.spec.ts` pass.

## Comments
