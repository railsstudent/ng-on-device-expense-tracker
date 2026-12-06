# 03: Migrate expense and history-insights features to SVG icon components

**What to build:** Replace all Material Symbols ligature spans across the expense extraction/review and history-insights features with the new standalone SVG icon components, using `@switch` for dynamic insight card and table-sort icons.

**Blocked by:** 01: Add SVG icon components and system font theme tokens

**Status:** done

- [x] Expense extraction and review form templates no longer render `.material-symbols-outlined` spans.
- [x] History-insights templates (chat, search form, mobile sort, result table, insights list) no longer render `.material-symbols-outlined` spans.
- [x] Dynamic insight card icons and table sort indicators render the matching SVG icon component via `@switch`.
- [x] History-insights list unit tests query `.app-icon` instead of `.material-symbols-outlined`, and all feature unit tests pass.
