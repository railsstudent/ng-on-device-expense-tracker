# Smarter, Faster Expense Search (Multi-Target & Saved Index)

## Problem

1. **Multi-item questions miss results:** When a user asks a **Query** with more than one topic (for example, *"coffee and bus last month"*), the app only looks for a single **Search Target** or falls back to the entire **Loaded Ledger**.
2. **Repeated work & slow first search:** Every time a user searches, the app re-processes **Expense** merchant names from scratch on the main UI thread, which can make the screen feel sluggish and drain battery on mobile.

## Goals

- **Answer multi-part questions:** Let a **Query** extract multiple **Search Targets** (e.g., `"coffee"` and `"bus"`) and match any **Expense** that fits at least one of them.
- **Keep the UI responsive:** Do the heavy indexing work in the background so saving an **Expense** or scrolling the app never freezes.
- **Remember past work:** Save each **Expense**'s search index on-device so searches don't redo the same work across page reloads, and clean it up automatically if an **Expense** is edited or deleted.

## User Experience & Behavior

- **Saving or editing an Expense:** Saving works immediately as before. Shortly after saving, the app indexes the **Expense** in the background and shows a brief toast notification when it's ready for semantic search.
- **Searching right after saving:** If a user searches before background indexing finishes, the **Query** still runs immediately without waiting or blocking.
- **Existing Expenses:** Any older **Expense** that hasn't been indexed yet is indexed automatically the first time a **Query** encounters it.
- **Editing or deleting an Expense:** Deleting an **Expense** or changing its merchant name clears its old search index so stale matches never appear.
- **Older browsers:** If background worker support isn't available on a device, search still works smoothly using the standard in-page fallback.

## Delivery Phases

1. **Cleanup (Tickets 01–03):** Consolidate shared AI model lifecycle handling so future changes are isolated and easy to maintain.
2. **Multi-Target Search (Ticket 04):** Support multiple **Search Targets** in a single **Query** without breaking single-target or broad summary questions.
3. **Saved Search Index (Tickets 05–06):** Store the search index on-device and move indexing to a background worker with automatic fallback.
4. **Background Indexing & Notification (Ticket 07):** Index new/edited **Expenses** after save, notify the user with a toast, and backfill older **Expenses** on first search.

## Manual Prompt Regression Check (Golden Query Set)

After updating how **Search Targets** are extracted, test these sample **Queries** in **History & Insights** to confirm single-item and summary questions haven't regressed:

- **Single-target (should stay 1 item, not split):**
  - `"How much did I spend on coffee last week?"` → `["coffee"]`
  - `"Find Bus ride expenses and find the costs, high costs, low costs, and frequencies."` → `["Bus ride"]`
  - `"Show all airport expenses and calculate the total."` → `["airport"]`
  - `"Starbucks coffee this month"` → `["Starbucks coffee"]`
  - `"Medical PET CT scan"` → `["Medical PET CT scan"]`
- **Broad / summary questions (should return no specific target):**
  - `"What was my highest expense?"` → `null`
  - `"Summarize my monthly spending."` → `null`
  - `"Compare my categories this month."` → `null`
- **Multi-target (should split only at real conjunctions):**
  - `"coffee and bus last month"` → `["coffee", "bus"]`
  - `"groceries or dining this week"` → `["groceries", "dining"]`
  - `"Starbucks and McDonald's"` → `["Starbucks", "McDonald's"]`
