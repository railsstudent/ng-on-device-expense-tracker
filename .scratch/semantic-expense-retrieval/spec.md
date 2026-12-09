Status: ready-for-agent

# Semantic Expense Retrieval for Insights Chat

## Problem Statement

When a user asks a focused question in the insights chat (such as `"How much did I spend on coffee?"`), the app sends every **Expense** in the **Loaded Ledger** to the AI assistant. The user also has no visual way to see which **Expense** rows were used to answer their question, making it harder to trust and verify the AI's response.

## Solution

When the user submits a valid **Query** by clicking Ask Gemma, the app automatically finds the **Relevant Expense Subset** from the **Loaded Ledger** by matching the meaning of the **Query** against each **Expense**'s merchant name and category—all on-device. Those matching rows are highlighted in the ledger table so the user can verify them, and only that **Relevant Expense Subset** is sent to the AI assistant. If no rows match (for example, on broad questions like `"What was my highest expense?"`) or if the matching model is unavailable, the app uses **Fallback Context** (sending the full **Loaded Ledger** with zero rows highlighted).

## User Stories

1. As a user, I want clicking Ask Gemma to automatically select and highlight the **Relevant Expense Subset** in the table, so that I can verify which **Expense** records the AI used to answer my **Query**.
2. As a user, I want highlighted rows to stay highlighted when I move between table pages or sort columns, without changing the table's row order, so that I can inspect matches anywhere in the **Loaded Ledger**.
3. As a user, I want broad questions that have no specific merchant or category match to fall back to **Fallback Context** (all rows sent, zero rows highlighted), so that I still get an accurate answer.
4. As a user, I want previous highlights cleared when I ask a new **Query** or search a new date range (and removed if I delete a highlighted **Expense**), so that the table always reflects my latest question.
5. As a user, I want this smart selection to run locally on my device and work offline once models are downloaded, so that my financial data stays private.

## Product & Behavior Decisions

- **Trigger & Guardrail**: Semantic selection runs only when the user clicks Ask Gemma for a **Query** that passes the existing relevance check.
- **Matching Criteria**: An ephemeral Gemma 4 call first extracts the core spending target (merchant, category, or topic) from the **Query** so analytical phrasing (_"costs, high costs, low costs, frequencies"_) does not dilute matching; broad queries with no specific target resolve directly to **Fallback Context**. Semantic matching then compares the extracted target against each **Expense**'s merchant name and category (excluding dates and amounts) at the `0.75` similarity threshold, returning all qualifying matches without a `topK` cap.
- **Fresh AI Context**: Whenever the **Relevant Expense Subset** changes, the AI assistant's summary and context are refreshed from that subset so its numbers match the highlighted rows.
- **Table Highlighting**: Matching rows are highlighted in place without re-sorting or pinning them to the top, and without showing raw match scores.
- **Offline & Error Resilience**: The embedding model is cached on-device alongside the app's other AI models; if it is unavailable or fails, the app seamlessly uses **Fallback Context**.

## Verification Criteria

- Asking a targeted or compound analytical **Query** (e.g., `"Find Bus ride expenses and find the costs, high costs, low costs, and frequencies."`) highlights **all** matching **Expense** rows above the threshold (including proper-noun variants and >15 matches) and sends only those rows to the AI assistant.
- Navigating pages or sorting the table preserves the row highlights.
- Asking a broad **Query** with no specific matches—or running when the embedding model is unavailable—sends the full **Loaded Ledger** and highlights zero rows.
- Submitting a new **Query**, searching a new date range, or deleting a highlighted **Expense** updates or clears the highlights appropriately.

## Out of Scope

- Saving precomputed expense embeddings permanently in local storage (computed in memory for the current demo).
- Live highlighting while typing before clicking Ask Gemma.
- Displaying match scores, pinning matched rows to the top of the table, or adding a manual toggle to turn semantic selection off.

## Further Notes

- Technical architecture and trade-offs are documented in [ADR 0017](../../docs/adr/0017-mediapipe-text-embedder-expense-retrieval.md) and [ADR 0018](../../docs/adr/0018-gemma-target-extraction-and-uncapped-retrieval.md).
- Domain terms are defined in [GLOSSARY.md](../../GLOSSARY.md).
