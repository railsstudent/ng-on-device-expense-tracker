# 01: `ExpenseEmbeddingService` with MediaPipe `UniversalEmbedder`

**What to build:** Create the `src/app/core/embedding/` domain folder and implement `ExpenseEmbeddingService` (alongside `src/app/core/ai/ai-delegate.util.ts`) using `@mediapipe/tasks-retrieval` (`UniversalEmbedder`) and `AI_MODEL_IDS.EXPENSE_EMBEDDER` to embed a **Query** and **Loaded Ledger** **Expense** records (`merchantName` + `category`), score them with `UniversalEmbedder.cosineSimilarity`, and return the **Relevant Expense Subset** (`Expense[]`).

**Blocked by:** None (`@mediapipe/tasks-retrieval` is installed, `/wasm-retrieval` is mapped in `angular.json`, and `AI_MODEL_IDS.EXPENSE_EMBEDDER` is defined in `src/app/core/ai/ai-model.const.ts`).

**Status:** done

## Implementation Details for Engineers

1. **Shared Delegate Utility (`src/app/core/ai/ai-delegate.util.ts`):**
   - Extract `resolveAiDelegate(modelUrl: string, win?: Window | null): 'GPU' | 'CPU' | undefined` (using `if (win?.navigator && 'gpu' in win.navigator)` without `Boolean(...)`) so both `ExpenseEmbeddingService` and `QueryGuardrailService` share it without duplication.

2. **`ExpenseEmbeddingService` (`src/app/core/embedding/expense-embedding.service.ts`):**
   - Include `formatExpenseForEmbedding(expense: Expense): string` as a helper in `expense-embedding.service.ts` returning `${expense.merchantName} ${expense.category}` (omits `transactionDate` and `amount`).
   - Mirror the structure and lifecycle pattern of `src/app/core/guardrail/query-guardrail.service.ts`:
     - Inject `WINDOW`, `DestroyRef`, and `AiModelCacheService`.
     - Use `#` private fields (`#embedder`, `#universalEmbedderPromise`, `#embeddingCache = new Map<string, Embedding>()`).
     - Register `this.#destroyRef.onDestroy(() => this.closeActiveEmbedder())` in the constructor.
   - Constants: `WASM_PATH = '/wasm-retrieval'`, default threshold, and default `topK`.
   - Lazy-load `const { FilesetResolver, UniversalEmbedder } = await import('@mediapipe/tasks-retrieval')`:
     - Resolve `await FilesetResolver.forRetrievalTasks(WASM_PATH)`.
     - Obtain `modelAssetPath` via `await this.#cacheService.getModelUrl(AI_MODEL_IDS.EXPENSE_EMBEDDER)`.
     - Resolve delegate via `resolveAiDelegate(AI_MODEL_URLS[AI_MODEL_IDS.EXPENSE_EMBEDDER], this.#window)`.
     - Initialize `UniversalEmbedder.createFromOptions(wasmFileset, { baseOptions: { modelAssetPath, delegate } })`.
     - Deduplicate concurrent initialization via `#universalEmbedderPromise` and reset `#universalEmbedderPromise = null` on failure so retries are possible.
   - `findRelevantExpenses(query: string, expenses: readonly Expense[]): Promise<Expense[]>`:
     - Return `[]` when `query.trim()` is empty, `expenses.length === 0`, the embedder is unavailable/uncached, or `embedText` throws.
     - Embed `query` with `embedder.embedText(query)` and read `result.embeddings[0]`.
     - For each expense, look up `this.#embeddingCache.get(formatExpenseForEmbedding(expense))`; if missing, call `embedder.embedText(text)`, read `result.embeddings[0]`, and cache it by `text`.
     - Score each expense with `UniversalEmbedder.cosineSimilarity(queryEmbedding, embedding)`, filter by `score >= threshold`, sort descending, slice to `topK`, and return `Expense[]`.
   - Expose `clearCache(): void` to clear `#embeddingCache`.

3. **Unit Tests:**
   - `src/app/core/embedding/expense-embedding.service.spec.ts`: mock `@mediapipe/tasks-retrieval` (`FilesetResolver.forRetrievalTasks`, `UniversalEmbedder.createFromOptions`, `UniversalEmbedder.cosineSimilarity`, `embedText`, `close`) and `AiModelCacheService` to test lazy init, concurrent init deduplication, string-keyed `Embedding` cache hits/deduplication, threshold + `topK` filtering, `DestroyRef` cleanup, and graceful `[]` fallback on uncached model or errors.

## Acceptance Criteria

- [x] `src/app/core/embedding/` contains `expense-embedding.interface.ts`, `expense-embedding.service.ts`, and `expense-embedding.service.spec.ts`, with `resolveAiDelegate` shared in `src/app/core/ai/ai-delegate.util.ts`.
- [x] `ExpenseEmbeddingService` lazy-loads `@mediapipe/tasks-retrieval` (`FilesetResolver.forRetrievalTasks('/wasm-retrieval')` and `UniversalEmbedder.createFromOptions`), uses `AI_MODEL_IDS.EXPENSE_EMBEDDER`, and cleans up via `DestroyRef.onDestroy(...)`.
- [x] Only `merchantName` and `category` are embedded for each **Expense**, and `Embedding` objects are cached in memory by formatted text (`Map<string, Embedding>`).
- [x] `findRelevantExpenses` scores with `UniversalEmbedder.cosineSimilarity`, filters by threshold and `topK`, and returns `[]` on 0 matches, uncached model, or runtime errors.
- [x] Unit tests in `expense-embedding.service.spec.ts` pass and lint clean.

## Comments
