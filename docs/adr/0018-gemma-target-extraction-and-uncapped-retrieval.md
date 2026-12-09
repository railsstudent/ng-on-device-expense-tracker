# 18. Gemma 4 Target Extraction & Uncapped Semantic Retrieval

**Status**: accepted

We decided to extract the semantic target from a **Query** using an ephemeral Gemma 4 `Conversation` (`SearchTargetService.extractSearchTarget`) before running `UniversalEmbedder` at `DEFAULT_THRESHOLD = 0.75`, and to remove the `DEFAULT_TOP_K = 15` cap in `ExpenseEmbeddingService`.

## Context & Rationale

Embedding a compound analytical **Query** verbatim (e.g., `"Find Bus ride expenses and find the costs, high costs, low costs, and frequencies."`) dilutes the embedding vector with analytical boilerplate (`costs`, `high`, `low`, `frequencies`). Because each **Expense** is embedded as `merchantName category`, rows containing extra proper nouns (`"Bus ride to Central Airport Travel"`, `"Bus Ride from HK International... Travel"`) can fall just below `DEFAULT_THRESHOLD = 0.75` and be omitted from both table highlights and Gemma 4's CSV context. Meanwhile, capping results at `DEFAULT_TOP_K = 15` silently truncates matching **Expenses**, corrupting frequency, high, low, and total calculations when more than 15 rows qualify.

## Decision

1. **Two-Stage Target Extraction (`SearchTargetService.extractSearchTarget`)**:
   - Isolate target extraction in a dedicated `SearchTargetService` (`src/app/core/insights/search-target.service.ts`) sharing `insight-response.utils.ts` with `InsightService`, keeping each service's prompts module-private.
   - Run a lightweight, single-turn ephemeral `Conversation` on `GemmaEngineService` to extract only the merchant/category/topic phrase (`{"target": "Bus ride"}`), or `{"target": null}` for broad aggregations with no specific spending target (e.g., `"What are my highest costs this month?"`).
   - Always delete the ephemeral `Conversation` in `finally` via `safeDeleteConversation`.
   - When `target === null`, `HistoryInsightsService.findRelevantExpenses` returns `[]` immediately—triggering **Fallback Context** without invoking `UniversalEmbedder`.
   - If target extraction fails or returns malformed output, gracefully fall back to passing the trimmed raw **Query** to `ExpenseEmbeddingService`.

2. **Preserve `DEFAULT_THRESHOLD = 0.75`, Remove `DEFAULT_TOP_K`**:
   - Keep `DEFAULT_THRESHOLD = 0.75` to prevent generic false-positive **Expenses** from leaking into the **Relevant Expense Subset**.
   - Remove `DEFAULT_TOP_K = 15` and `.slice(0, DEFAULT_TOP_K)` from `ExpenseEmbeddingService.filterSortedRelevantExpenses` so every **Expense** meeting `similarity >= 0.75` is highlighted and included in Gemma 4's context.

## Considered Options

- **Lowering `DEFAULT_THRESHOLD` (e.g., to `0.70`)**: Rejected because `0.70` admits unrelated generic **Expense** rows, polluting both highlights and Gemma 4's calculations.
- **Hybrid lexical + semantic matching**: Rejected to keep **Relevant Expense Subset** purely semantic so conceptual queries (e.g., `"commute"` $\rightarrow$ `"Bus ride"`) remain consistent without keyword special-casing.
- **Rule-based stop-word stripping**: Rejected as not scalable across arbitrary natural-language phrasings.

## Consequences

- **Higher Recall Without Sacrificing Precision**: Compound analytical queries isolate their core topic (`"Bus ride"`) before embedding, recovering proper-noun **Expense** variants without lowering `0.75`.
- **Complete Aggregates**: Removing `DEFAULT_TOP_K` guarantees that counts, highs, lows, and totals reflect all qualifying **Expenses** in the **Loaded Ledger**.
- **Extra Pre-Retrieval Latency**: Targeted queries incur one short ephemeral Gemma 4 call before `UniversalEmbedder` runs; broad queries (`target === null`) skip embedding entirely.
