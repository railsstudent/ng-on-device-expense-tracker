# 02: Multi-Model Downloader UI (One Card, Dynamic Progress Bars & "Download All")

**What to build:** Update `ModelDownloaderService` and `ModelDownloaderComponent` so users see a single "Local AI Model Status" card listing every configured model with its own progress bar and status pill (`Ready`, `%`, `Cached`, or `Failed`), can trigger parallel downloads or retry failed downloads with one button, and see the active offline-ready state once all models are cached.

**Blocked by:** 01: Multi-Model Catalog & `AiModelCacheService`.

**Status:** ready-for-agent

## Implementation Details for Engineers

1. **Update `ModelDownloaderService`:**
   - Expose `models = this.#cacheService.models` (`AiModelCacheItem[]`, each `{ id, state }`).
   - Expose `isAllCached = this.#cacheService.allCached`.
   - Expose `isDownloading = this.#cacheService.isAnyDownloading`.
   - Expose `hasError = this.#cacheService.hasAnyError`.
   - Update `isDownloadDisabled = computed(() => !this.isOnline() && !this.isAllCached())`.
   - Replace `downloadModel()` with `downloadAllModels(): Promise<void>` delegating to `this.#cacheService.downloadAllModels()`.
2. **Update `ModelDownloaderComponent` (`.ts`, `.html`, `.css`):**
   - Bind `models`, `isAllDownloaded` (`isAllCached`), `isDownloading`, `hasError`, and `isDownloadDisabled`.
   - `startDownload()` guards with `if (this.isDownloading() || this.isAllDownloaded()) return;` and calls `this.#service.downloadAllModels()`.
   - Keep **one outer `.model-status-card`**:
     - When `!isAllDownloaded()`: render `@for (item of models(); track item.id)` with:
       - Model label (`item.id`, e.g., `gemma-4`, `embedding-gemma-2`).
       - Status pill: `Cached` (`status === 'cached'`), `{{ item.state.progress }}%` (`status === 'downloading'`), `Failed` (`status === 'error'`, styled in red), or `Ready` (`status === 'not-downloaded'`).
       - Accessible linear progress bar (`role="progressbar"`, `aria-valuenow`, `[style.width.%]="item.state.progress"`).
     - Single action button disabled when `isDownloadDisabled() || isDownloading()`:
       - `DOWNLOADING MODELS...` when `isDownloading()`
       - `RETRY DOWNLOAD` when `hasError()`
       - `DOWNLOAD ALL MODELS` otherwise
     - When `isAllDownloaded()`: show the emerald active state (`Local AI Models Active` / `On-device inference & guardrails are fully functional & offline ready.`).
   - Follow Tailwind CSS v4 `@reference "../../../../../styles.css";` and `@apply` rules in component CSS.

## Acceptance Criteria

- [ ] `ModelDownloaderService` exposes `models`, `isAllCached`, `isDownloading`, `hasError`, `isDownloadDisabled`, and `downloadAllModels()`.
- [ ] `ModelDownloaderComponent` renders one card with an arbitrary number of model progress bars via `@for` (verified with 2+ models).
- [ ] Each model row displays `item.id`, its own status pill (`Ready`, `%`, `Cached`, `Failed`), and its progress bar width.
- [ ] The action button displays `DOWNLOAD ALL MODELS`, `DOWNLOADING MODELS...`, or `RETRY DOWNLOAD` appropriately, and blocks concurrent clicks while downloading.
- [ ] Unit tests for `ModelDownloaderService` and `ModelDownloaderComponent` pass.

## Comments
