# 01: Add SVG icon components and system font theme tokens

**What to build:** Define the system font theme variables (`--font-sans`, `--font-mono`), `.app-icon` utility styles, and standalone per-icon inline SVG components for all icons currently used in the app, alongside the existing font setup so nothing breaks.

**Blocked by:** None (can start immediately)

**Status:** done

- [x] `--font-sans` and `--font-mono` theme tokens are defined in global styles, and `body` uses `--font-sans`.
- [x] `.app-icon` and `.app-icon > svg` global styles are added with a `24px` (`size-6`) default size and `inline-flex items-center justify-center shrink-0 select-none`.
- [x] Every distinct Material Symbols icon used in the app has a corresponding standalone SVG component with `host: { class: 'app-icon', 'aria-hidden': 'true' }` under the shared UI icons directory.
- [x] Existing app build and tests remain green.
