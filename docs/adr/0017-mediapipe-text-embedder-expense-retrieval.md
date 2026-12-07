# 17. MediaPipe UniversalEmbedder for On-Device Semantic Expense Retrieval

**Status**: accepted

We decided to use `@mediapipe/tasks-retrieval` (`UniversalEmbedder` with `embeddinggemma-2-text-270m.litertlm`) to perform on-device semantic retrieval over the **Loaded Ledger** when a user submits a **Query** in the insights chat, highlighting the **Relevant Expense Subset** in the ledger table and re-priming `InsightService` with only that subset.

## Context & Rationale

As documented in [ADR 0013](0013-on-device-token-and-search-range-guardrails.md), the local Gemma 4 session operates under a strict 4,096-token WebGPU budget. Currently, `InsightService` sends the entire **Loaded Ledger** (up to 31 days of **Expense** records) in its priming prompt, even when the user's **Query** targets a specific spending area (e.g., `"How much did I spend on coffee?"`). Sending unrelated records wastes prefill tokens and gives the user no visual feedback in the table about which **Expense** entries informed Gemma 4's response.

We need an on-device retrieval step that:

1. Runs completely offline after initial model download using the existing `JMWebAIModels` Cache Storage (`AiModelCacheService`).
2. Executes after `QueryGuardrailService` ([ADR 0015](0015-mediapipe-decision-maker-query-guardrail.md)) confirms the **Query** is `relevant` and the user clicks Ask Gemma.
3. Lets the user visually verify the selected **Relevant Expense Subset** in `HistoryResultTableComponent` across pagination and sorting.

## Decision

### 1. UniversalEmbedder, Shared Model URL & Separate WASM Path

- Add `@mediapipe/tasks-retrieval` (`UniversalEmbedder`) and register `AI_MODEL_IDS.EXPENSE_EMBEDDER` pointing to the same `embeddinggemma-2-text-270m.litertlm` URL as `AI_MODEL_IDS.EMBEDDING_GEMMA_2`, with `AiModelCacheService` deduplicating downloads and blob URLs by URL ([ADR 0014](0014-multi-model-ai-cache-catalog.md)).
- Map `node_modules/@mediapipe/tasks-retrieval/wasm` to `/wasm-retrieval` in `angular.json` instead of sharing `/wasm` with `@mediapipe/tasks-decision`, preventing WASM/JS filename collisions and keeping binary assets out of `public/`.

### 2. In-Memory `merchantName + category` Embedding & Cosine Filtering

- Embed each **Expense** in-memory using `UniversalEmbedder.embedText` on `merchantName` and `category` only (omitting `transactionDate` and `amount`, as date text dilutes similarity for non-date queries). Given the 31-day search cap (~30–120 rows), in-memory embedding avoids IndexedDB schema changes for this demo while remaining easy to persist later.
- Compute cosine similarity between the **Query** embedding and each **Expense** embedding, keeping entries that pass both a minimum similarity threshold and a `topK` cap.

### 3. Per-Subset `InsightService` Re-Priming & Fallback Context

- Update `InsightService` to detect when the passed **Expense** subset differs from `#lastPrimedExpenses` (by IDs/length, not just array reference) and re-prime Gemma 4 with `computeExpenseStatsJson` and compact CSV computed strictly from that subset.
- **Fallback Context**: If 0 **Expense** entries pass the similarity threshold (common for broad queries like `"What was my highest expense?"`) or if `UniversalEmbedder` fails or is uncached, pass the full **Loaded Ledger** to Gemma 4 and highlight 0 rows in the table.

### 4. Persistent Table Highlighting Without Re-Ordering

- Store matched **Expense** IDs as a `ReadonlySet<number>` in `HistoryInsightsComponent` (cleared on new `onAskGemma` submit or `onSearch`, and pruned on delete).
- `HistoryResultTableComponent` highlights rows by `expense.id` without changing sort order or pinning rows, so highlights remain intact across Next/Previous page navigation and column sorting.

## Considered Options

- **Including `transactionDate` in embeddings / persisting in IndexedDB**: Deferred; dates lower similarity on general merchant/category queries, and the 31-day cap keeps in-memory embedding fast.
- **Keeping a single full-ledger conversation in `InsightService`**: Rejected because `precomputedSummary` JSON must match the CSV rows in context; per-subset re-priming keeps math guardrails accurate.
- **Hard empty state on 0 matches**: Rejected because aggregate queries without merchant/category terms would fail instead of using **Fallback Context**.

## Consequences

- **Focused Context & Visual Verification**: Targeted queries send fewer tokens to Gemma 4, and highlighted rows let users audit the exact records used.
- **Graceful Degradation**: Broad queries and uncached/offline embedder failures fall back to **Fallback Context** without blocking chat.
- **Future Persistence Path**: Moving embeddings from in-memory to IndexedDB later only requires changing the retrieval service's cache layer.

## Relationships

- **Extends**: [ADR 0013](0013-on-device-token-and-search-range-guardrails.md) (1-month **Loaded Ledger** bound and `InsightService` priming), [ADR 0014](0014-multi-model-ai-cache-catalog.md) (multi-model cache catalog), [ADR 0015](0015-mediapipe-decision-maker-query-guardrail.md) (`QueryGuardrailService` pre-submit gate).
