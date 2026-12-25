# 02: Multi-Target Search Extraction and Union Retrieval

**What to build:** Update `SearchTargetService` and `parseSearchTargetResponse` to extract multiple **Search Targets** (`{"targets": [...]}`) from compound **Queries** (e.g., `"coffee and bus last month"`), and update `ExpenseEmbeddingService.findRelevantExpenses` to accept `string | string[]` and return the union of matching **Expense** records.

**Blocked by:** `01-managed-model-session-cleanup.md`.

**Status:** todo

## Implementation Details for Engineers

1. **Follow TDD (Red-Green-Refactor):**
   - Update `insight-response.utils.spec.ts`, `search-target.service.spec.ts`, `expense-embedding.service.spec.ts`, and `history-insights.service.spec.ts` **first** (red) with multi-target cases before changing the implementation.

2. **`parseSearchTargetResponse` (`src/app/core/insights/insight-response.utils.ts`):**
   - Change return type to `string[] | null` (or add/update `parseSearchTargetsResponse` — keep naming consistent across callers).
   - Support both formats:
     - `{"targets": ["coffee", "bus"]}` → trim items, drop empty/`"null"` strings, deduplicate case-insensitively or preserve trimmed strings; return `null` if array is empty.
     - `{"targets": null}` or `{"target": null}` → return `null` (broad aggregation **Query**, uses **Fallback Context**).
     - Backward compatibility: `{"target": "coffee"}` → return `["coffee"]`.
     - Malformed JSON / unexpected shape → return `[fallbackQuery]`.

3. **`SearchTargetService` (`src/app/core/insights/search-target.service.ts`):**
   - Update `TARGET_EXTRACTION_PROMPT` to instruct Gemma 4 to output `{"targets":["<phrase1>","<phrase2>"]}` or `{"targets":null}` with few-shot examples covering both single-target (`"How much did I spend on coffee last week?" -> {"targets":["coffee"]}`), multi-target (`"How much did I spend on coffee and bus last month?" -> {"targets":["coffee","bus"]}`), and broad queries (`"Summarize my monthly spending." -> {"targets":null}`).
   - Update `extractSearchTarget(query: string): Promise<string[] | null>` (returning `null` for blank/broad queries, `[trimmed]` on error/unavailable engine).

4. **`ExpenseEmbeddingService` (`src/app/core/embedding/expense-embedding.service.ts`):**
   - Update `findRelevantExpenses(targets: string | string[], expenses: Expense[]): Promise<Expense[]>`:
     - Normalize `targets` into `string[]` (trim each, filter out empty strings). Return `[]` if normalized targets or `expenses` is empty.
     - Embed all unique normalized targets once (`targetEmbeddings: Embedding[]`).
     - In `evaluateExpenses`, retain an **Expense** (union semantics, no `topK` cap) if _any_ 3-word merchant window clears `DEFAULT_THRESHOLD` for _any_ target embedding, breaking early once the **Expense** matches so each **Expense** appears at most once in the **Relevant Expense Subset**.

5. **`HistoryInsightsService` (`src/app/features/history-insights/components/history-insights/services/history-insights.service.ts`):**
   - Update `findRelevantExpenses` to check `if (!searchTargets || searchTargets.length === 0) { return []; }` and pass `searchTargets` to `expenseEmbeddingService.findRelevantExpenses(searchTargets, expenses)`.

## TDD Test Cases to Write First

- `insight-response.utils.spec.ts`:
  - Parses `{"targets":["coffee","bus"]}` → `['coffee', 'bus']`.
  - Parses `{"targets":null}` and `{"targets":[]}` → `null`.
  - Backward-compatible with `{"target":"airport"}` → `['airport']` and `{"target":null}` → `null`.
  - Falls back to `[fallbackQuery]` on malformed JSON.
- `search-target.service.spec.ts`:
  - Returns `['coffee', 'bus']` for multi-target prompt responses and `null` for broad queries.
- `expense-embedding.service.spec.ts`:
  - Given `['coffee', 'bus']`, returns the union of expenses matching `'coffee'` or `'bus'` without duplicating an expense that matches both.
  - Given `['coffee', 'unmatched']`, still returns expenses matching `'coffee'`.
  - Still accepts a single `string` if passed.

## Acceptance Criteria

- [ ] `SearchTargetService.extractSearchTarget` extracts `string[] | null` using `{"targets": [...]}` while remaining backward-compatible with `{"target": "..."}`.
- [ ] `ExpenseEmbeddingService.findRelevantExpenses` accepts `string | string[]` and returns the deduplicated union of matching **Expense** records.
- [ ] No `topK` cap is applied; threshold remains `DEFAULT_THRESHOLD`.
- [ ] All updated unit tests pass and lint clean.

## Comments
