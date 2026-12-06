# Inline SVG Icon Components and System Font Stack

Bundling `@fontsource/material-symbols-outlined` and `@fontsource/inter` inflated the initial CSS/asset payload with large `.woff2` font files (most notably the full Material Symbols Outlined variable icon font) even though the app only uses ~25 icons. We decided to remove both `@fontsource` packages, switch `styles.css` to a system font stack (`--font-sans` / `--font-mono`), and render icons as standalone per-icon inline SVG components under `src/app/shared/ui/icons/` styled with `.app-icon`.

## Considered Options

- **Keep `@fontsource/*` packages:** Convenient `<span class="material-symbols-outlined">` ligatures and offline support, but forces multi-megabyte font assets into the build for a small icon set.
- **Google Fonts CDN (`fonts.googleapis.com` with `icon_names` subsetting):** Small network payload, but introduces an external network dependency that breaks offline-first PWA guarantees unless runtime-cached.
- **Per-icon standalone SVG components (`shared/ui/icons/`):** Zero font downloads, works offline out of the box, and allows Angular's bundler to tree-shake icons per lazy route.

## Consequences

- Each new icon requires adding a small standalone component in `src/app/shared/ui/icons/` instead of typing a Material Symbols ligature string.
- Dynamic icon bindings (such as insight card icons and table sort indicators) use `@switch` in templates to select the corresponding icon component.
