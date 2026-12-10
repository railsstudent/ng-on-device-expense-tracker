# 07: Prompt Refinement & 3-Word Sliding-Window Expense Embedding

**What to build:** Improve **Relevant Expense Subset** recall and precision by (1) tightening `TARGET_EXTRACTION_PROMPT` so Gemma 4 strips generic ledger/aggregation words and time ranges (plus handling string `"null"` in `parseSearchTargetResponse`), and (2) splitting `expenseText` (`${expense.merchantName} ${expense.category}`) into 3-word sliding windows when it exceeds 3 words so multi-word merchant/category rows are not diluted below `DEFAULT_THRESHOLD = 0.75`.

**Blocked by:** `.scratch/semantic-expense-retrieval/issues/05-gemma-target-extraction-and-uncapped-retrieval.md`, `.scratch/semantic-expense-retrieval/issues/06-sequential-conversation-release.md` (both `done` — can start immediately).

**Status:** done

## Exact Changes

### 1. Tighten `TARGET_EXTRACTION_PROMPT` in `src/app/core/insights/search-target.service.ts`

Replace `TARGET_EXTRACTION_PROMPT` (lines 5–14) with:

```ts
const TARGET_EXTRACTION_PROMPT = (userQuery: string) =>
  `Extract ONLY the core spending target (merchant, item, or category) from this expense query.
Exclude generic words (expenses, costs, spending, transactions, frequencies, totals, high, low) and time ranges (today, this month, last week).
Output ONLY raw JSON (no markdown or filler): {"target":"<phrase>"} or {"target":null} if the query asks about overall spending, totals, or comparisons with no specific merchant, item, or category.

Examples:
- "Find Bus ride expenses and find the costs, high costs, low costs, and frequencies." -> {"target":"Bus ride"}
- "Show all airport expenses and calculate the total." -> {"target":"airport"}
- "How much did I spend on coffee last week?" -> {"target":"coffee"}
- "What was my highest expense?" -> {"target":null}
- "Summarize my monthly spending." -> {"target":null}

Query: "${userQuery}"`;
```

> Note: Keep `SearchTargetService.extractSearchTarget` running Gemma for all non-empty queries (do not skip `<= 3`-word queries).

---

### 2. Treat String `"null"` as `null` in `src/app/core/insights/insight-response.utils.ts`

In `parseSearchTargetResponse` (lines 61–64), update the string branch:

```ts
if (typeof parsed.target === 'string') {
  const target = parsed.target.trim();
  return target.length === 0 || target.toLowerCase() === 'null' ? null : target;
}
```

Add a unit test in `src/app/core/insights/insight-response.utils.spec.ts` verifying `parseSearchTargetResponse({ content: '{"target":"null"}' }, 'fallback')` returns `null`.

---

### 3. Add 3-Word Sliding Window on `expenseText` in `src/app/core/embedding/expense-embedding.service.ts`

Add a module-private constant and helper:

```ts
const EXPENSE_TEXT_WINDOW_SIZE = 3;

function buildTextWindows(text: string, windowSize = EXPENSE_TEXT_WINDOW_SIZE): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) {
    return [];
  }
  if (words.length <= windowSize) {
    return [words.join(' ')];
  }
  const windows: string[] = [];
  for (let i = 0; i <= words.length - windowSize; i = i + 1) {
    windows.push(words.slice(i, i + windowSize).join(' '));
  }
  return windows;
}
```

Update `evaluateExpenses` (lines 61–79) to iterate over `buildTextWindows(expenseText)`, caching each window string in `this.#embeddingCache` and breaking early once a window meets `DEFAULT_THRESHOLD`:

```ts
  private async evaluateExpenses(
    expenses: Expense[],
    queryEmbedding: Embedding,
    universalEmbedder: UniversalEmbedder,
    cosineSimilarity: (u: Embedding, v: Embedding) => number,
  ): Promise<Expense[]> {
    const relevantExpenses: Expense[] = [];
    for (const expense of expenses) {
      const windows = buildTextWindows(`${expense.merchantName} ${expense.category}`);
      for (const windowText of windows) {
        const windowEmbedding =
          this.#embeddingCache.get(windowText) ?? (await universalEmbedder.embedText(windowText)).embeddings[0];
        this.#embeddingCache.set(windowText, windowEmbedding);
        const similarity = cosineSimilarity(queryEmbedding, windowEmbedding);
        if (similarity >= DEFAULT_THRESHOLD) {
          relevantExpenses.push(expense);
          break;
        }
      }
    }
    return relevantExpenses;
  }
```

Add a unit test in `src/app/core/embedding/expense-embedding.service.spec.ts` verifying that a 4+ word `expenseText` (e.g., `merchantName: 'Bus ride'`, `category: 'Transport Travel'`) is split into 3-word windows (`'Bus ride Transport'`, `'ride Transport Travel'`), matches when one window scores `>= 0.75` even if the full string is not embedded, and stops checking remaining windows once matched.

## Acceptance Criteria

- [x] `TARGET_EXTRACTION_PROMPT` excludes generic ledger/aggregation words and time ranges, and includes the airport expenses and broad-spending `null` examples.
- [x] `parseSearchTargetResponse` returns `null` when Gemma outputs `{"target":"null"}` (case-insensitive).
- [x] `ExpenseEmbeddingService.evaluateExpenses` uses 3-word sliding windows (`buildTextWindows`) for `expenseText` with `> 3` words, skips empty `expenseText`, caches each window string in `#embeddingCache`, and matches as soon as any window scores `>= 0.75`.
- [x] Unit tests in `insight-response.utils.spec.ts` and `expense-embedding.service.spec.ts` pass, and `npx eslint` / `npm run cspell` report 0 issues.

## Comments
