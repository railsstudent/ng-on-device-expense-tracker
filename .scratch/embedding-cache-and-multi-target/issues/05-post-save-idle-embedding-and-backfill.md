# 05: Post-Save Background Embedding, Toast Notification, and Existing-Record Backfill

**What to build:** Schedule background embedding in the Web Worker after an **Expense** is inserted or updated (`requestIdleCallback` with `200ms` timeout fallback, never blocking the save path), persist quantized `Int8Array` vectors to IndexedDB (`embeddings` table), notify the user via a toast when ready, and backfill uncached existing **Expenses** during `findRelevantExpenses` without blocking on pending save jobs.

**Blocked by:** `03-embedding-database-schema.md`, `04-angular-web-worker-embedder.md`.

**Status:** todo

## Implementation Details for Engineers

1. **Follow TDD (Red-Green-Refactor):**
   - Write unit tests **first** (red) covering post-save idle scheduling (`requestIdleCallback` vs `200ms` `setTimeout`), cross-expense `textHash` reuse, toast notification after persistence, non-blocking query behavior when a save's embedding isn't ready yet, and existing-record backfill during search.

2. **Idle Post-Save Scheduling (`ExpenseEmbeddingService.scheduleExpenseEmbedding(expense: Expense)`):**
   - Never call inside `DatabaseService.insert` / `update` transaction itself; call _after_ the save handler returns (e.g., from `ExtractExpenseComponent` or the expense save caller).
   - Schedule via `window.requestIdleCallback(() => void this.embedAndPersistExpense(expense))` if `typeof requestIdleCallback === 'function'`, otherwise `setTimeout(() => void this.embedAndPersistExpense(expense), 200)`.
   - Guard against concurrent/duplicate scheduling for the same `expense.id` (e.g., if edited 3 times quickly, cancel/skip redundant pending work or let `textHash` + `[expenseId+modelId+modelVersion]` check skip already-persisted windows).
   - **Memory note:** Do not open a Gemma 4 session while warming; `extract-expense` has already finished extraction when the user clicks Save.

3. **`embedAndPersistExpense(expense: Expense)` Flow:**
   - Ensure `expense.id` is defined and `buildTextWindows(expense.merchantName)` is non-empty.
   - Compute `textHash` (`hashWindowText(windowText)`) for each window.
   - Check `db.getExpenseEmbeddings(expense.id, modelId, modelVersion)` — skip windows already cached for this `expenseId` + `modelVersion`.
   - For each missing window:
     - First check `db.findEmbeddingByHash(modelId, modelVersion, textHash)`. If found, copy `{ vector, scale, dim }` into a new `ExpenseEmbeddingRecord` for `expense.id` without calling the worker/embedder.
     - Otherwise, embed via `embedText(windowText)` (Web Worker or main-thread fallback), quantize with `quantizeVector(...)`, and build the `ExpenseEmbeddingRecord`.
   - Persist new records via `db.saveExpenseEmbeddings(records)`.
   - Once persisted (and only when at least one new record was saved), inject `ToastService` (`@/shared/ui/components/toast/toast.service`) and call `this.#toastService.show(..., 'success')` (e.g., `'Expense indexed for semantic search.'`) — `ToastContainerComponent` is already mounted globally in `app.component.html`.

4. **Query-Time Read & Existing-Record Backfill (`ExpenseEmbeddingService.findRelevantExpenses`):**
   - Remove the temporary in-memory `#embeddingCache` `Map`.
   - For each **Expense** in the **Loaded Ledger**:
     - If `expense.id !== undefined`, load cached rows via `db.getExpenseEmbeddings(expense.id, modelId, modelVersion)`.
     - Dequantize cached `Int8Array` vectors (`dequantizeVector(record.vector, record.scale)`) and score against `targetEmbeddings`.
     - **Existing-record backfill:** For any window of `expense` not yet in `embeddings` (e.g., pre-existing records or after a `modelVersion` bump), check `findEmbeddingByHash` or embed via `embedText(windowText)`, quantize, and persist via `saveExpenseEmbeddings` so it is cached for future **Queries**.
     - **Non-blocking guarantee:** Do not await any separate in-flight `scheduleExpenseEmbedding` background promise during `findRelevantExpenses`; if a brand-new **Expense**'s idle job hasn't completed yet, `findRelevantExpenses` simply uses whatever is in IndexedDB (or embeds on the fly if idle hasn't started) without deadlocking or stalling the query.

5. **Conventions (`AGENTS.md`):**
   - Use `#` private fields, `@/` imports, and defer full `npm run lint` / `npm run test:once` / `npm run build` until all edits for the ticket are complete.

## TDD Test Cases to Write First

- `expense-embedding.service.spec.ts`:
  - `scheduleExpenseEmbedding` uses `requestIdleCallback` when available and falls back to `setTimeout(..., 200)` when unavailable; does not run synchronously during save.
  - `embedAndPersistExpense` reuses an existing `Int8Array` vector via `findEmbeddingByHash` without invoking the worker/embedder, persists the new `ExpenseEmbeddingRecord`, and shows a toast.
  - Editing the same **Expense** 3 times only runs `embedText` when `merchantName` window hashes are not yet cached.
  - `findRelevantExpenses` scores dequantized vectors from IndexedDB without calling `embedText` for cached windows, and backfills + persists uncached existing **Expense** windows as encountered.

## Acceptance Criteria

- [ ] New/updated **Expenses** are embedded off the save path via `requestIdleCallback` / `200ms` timeout in the Web Worker and saved to `embeddings`.
- [ ] User receives a toast notification once post-save embedding completes.
- [ ] Existing uncached **Expenses** are backfilled into `embeddings` lazily during `findRelevantExpenses`.
- [ ] In-memory `#embeddingCache` `Map` is removed in favor of IndexedDB (`DatabaseService`).
- [ ] All unit tests, `npm run lint`, and `npm run build` pass.

## Comments
