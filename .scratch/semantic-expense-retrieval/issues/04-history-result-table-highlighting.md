# 04: Row Highlighting in `HistoryResultTableComponent`

**What to build:** Add an optional `highlightedIds` signal input to `HistoryResultTableComponent` (`src/app/features/history-insights/components/history-result-table/`) so matched **Expense** rows are visually highlighted in place across pagination and column sorting without changing row order or displaying similarity scores.

**Blocked by:** None (can be built in parallel with Tickets 01–03; wired in Ticket 03).

**Status:** open

## Implementation Details for Engineers

1. **Component Input (`src/app/features/history-insights/components/history-result-table/history-result-table.component.ts`):**
   - Add an optional signal input:
     ```ts
     readonly highlightedIds = input<ReadonlySet<number>>(new Set());
     ```
   - Do **not** alter `sortedExpenses` or `paginatedExpenses` ordering or pinning.

2. **Template Class Binding (`src/app/features/history-insights/components/history-result-table/history-result-table.component.html`):**
   - On `<tr class="table-body-row">` inside `@for (item of paginatedExpenses(); track item.id)`:
     ```html
     <tr
       class="table-body-row"
       [class.table-body-row-highlighted]="item.id !== undefined && highlightedIds().has(item.id)"
     ></tr>
     ```
   - Do not render raw cosine similarity scores in any column or tooltip.

3. **Tailwind v4 Styling (`src/app/features/history-insights/components/history-result-table/history-result-table.component.css`):**
   - Using `@reference "../../../../../styles.css";` and `@apply`, add `.table-body-row-highlighted` adhering to the Premium Light Theme (e.g., subtle indigo/amber tint such as `@apply bg-indigo-50/70 hover:bg-indigo-100/70;` and an inset left accent `box-shadow` or border indicator that works cleanly on both desktop table rows and responsive mobile cards).

4. **Unit Tests (`src/app/features/history-insights/components/history-result-table/history-result-table.component.spec.ts`):**
   - Verify rows whose `id` is in `highlightedIds()` receive `.table-body-row-highlighted`, while non-matching rows do not.
   - Verify row order is unchanged when `highlightedIds()` is set.
   - Verify highlights persist when sorting columns or navigating between pages (`nextPage()` / `prevPage()`).

## Acceptance Criteria

- [ ] `HistoryResultTableComponent` accepts `highlightedIds = input<ReadonlySet<number>>(new Set())`.
- [ ] Matching rows get `.table-body-row-highlighted` without changing sort order, pagination clamping, or showing similarity scores.
- [ ] Styling uses Tailwind v4 `@apply` in `history-result-table.component.css` and follows the Premium Light Theme.
- [ ] Unit tests in `history-result-table.component.spec.ts` pass.

## Comments
