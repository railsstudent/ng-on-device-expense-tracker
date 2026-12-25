# On-Device Expense Tracker

An offline-first personal finance application that records receipts and answers natural-language questions about spending entirely on-device.

## Language

**Expense**:
A single recorded purchase with a merchant name, amount, transaction date, and category.
_Avoid_: Transaction, entry, item, record

**Loaded Ledger**:
The bounded set of **Expense** entries currently fetched for the active date range in the history view.
_Avoid_: Full dataset, search results, raw rows

**Query**:
A user's natural-language financial question submitted in the insights chat after passing the query guardrail.
_Avoid_: Prompt, search term, input

**Relevant Expense Subset**:
The **Expense** entries selected from the **Loaded Ledger** as semantically similar to a **Query**, used both to highlight matching rows in the table and to scope the AI insight context.
_Avoid_: Filtered rows, matched items, retrieval results

**Fallback Context**:
Using the entire **Loaded Ledger** with zero highlighted rows when no **Expense** meets the similarity criteria or when semantic selection is unavailable.
_Avoid_: Default list, unfiltered mode

**Search Target**:
A specific merchant, item, or category phrase extracted from a **Query** (singular or multiple) and used to select the **Relevant Expense Subset**.
_Avoid_: Keyword, search term, filter string
