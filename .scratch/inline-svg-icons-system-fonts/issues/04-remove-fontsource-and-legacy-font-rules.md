# 04: Remove `@fontsource` packages, `@font-face` rules, and broken font preloads

**What to build:** Remove `@fontsource/inter` and `@fontsource/material-symbols-outlined` dependencies, delete the legacy `@font-face` blocks, `--font-display`, and `.material-symbols-outlined` CSS rules, and remove the dead `fonts/` `<link rel="preload">` tags so the build ships zero bundled font assets.

**Blocked by:** 02: Migrate shared UI and PWA alert to SVG icon components, 03: Migrate expense and history-insights features to SVG icon components

**Status:** done

- [x] `@fontsource/inter` and `@fontsource/material-symbols-outlined` are removed from `package.json` (run `npm install` outside sandbox to sync `package-lock.json` if needed).
- [x] No `@font-face` blocks, `--font-display`, or `.material-symbols-outlined` references remain in the codebase.
- [x] Dead `fonts/` preload `<link>` tags are removed from `index.html`.
- [x] Full test suite, linter, and production build pass with no `.woff2` font files in the build output.
