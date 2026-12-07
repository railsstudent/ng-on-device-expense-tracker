# 02: `InsightService` ID-Based Subset Deduplication

**What to build:** Update `InsightService` (`src/app/core/insights/insight.service.ts`) so `streamInsights` compares `#lastPrimedExpenses` against the incoming `expenses` array by expense IDs/length rather than reference equality alone, avoiding redundant re-priming when consecutive queries match the exact same **Relevant Expense Subset**.

**Blocked by:** None.

**Status:** done

## Implementation Details for Engineers

1. **Structural Comparison Helper (`src/app/core/insights/insight.service.ts`):**
   - Add a pure helper function `areExpenseListsEqual(a: readonly Expense[] | null, b: readonly Expense[]): boolean`:
     - Return `false` if `a === null` or `a.length !== b.length`.
     - Compare each element `i`:
       - If both `a[i].id !== undefined` and `b[i].id !== undefined`, require `a[i].id === b[i].id`.
       - Otherwise fall back to `a[i] === b[i]`.
   - Replace line 181 (`const isContextDifferent = this.#lastPrimedExpenses !== expenses;`) with:
     ```ts
     const isContextDifferent = !areExpenseListsEqual(this.#lastPrimedExpenses, expenses);
     ```

2. **Unit Tests (`src/app/core/insights/insight.service.spec.ts`):**
   - Verify that passing a new array instance with the **same** expense IDs reuses the existing Gemma 4 conversation without calling `primeContext` / `createConversation` again (until `maxConversationTurns` is reached).
   - Verify that passing a subset with **different** expense IDs (or switching between a subset and the full **Loaded Ledger**) triggers `primeContext` with `computeExpenseStatsJson(expenses)` and the new subset CSV.

## Acceptance Criteria

- [x] `areExpenseListsEqual` compares `#lastPrimedExpenses` and `expenses` by length and `id` (with reference fallback when `id` is `undefined`).
- [x] Re-priming occurs whenever the **Relevant Expense Subset** changes or falls back to **Fallback Context**, and is skipped when consecutive queries resolve to the same expense IDs.
- [x] Unit tests in `insight.service.spec.ts` cover both subset change and identical-ID reuse and pass.

## Comments
