# Specification: Multi-Model On-Device AI Cache & Downloader UI

Status: ready-for-agent

## Problem Statement

The application currently assumes a single on-device AI model (`gemma-4`) in both its local caching service and its downloader UI. To support an on-device query guardrail model (`embedding-gemma-2`) alongside `gemma-4` for financial insights and receipt extraction, the caching layer and UI must support an arbitrary number of models, download them in parallel, and track each model's cache status and download progress independently.

## Solution

Replace the single-model URL and state with a typed **AI Model Catalog** keyed by **Model ID**. The cache service tracks per-model state in a reactive map, inspects all configured models in Cache Storage at startup, downloads all models in parallel when triggered, and resolves each model's cached `blob:` URL by its **Model ID**. The downloader UI renders a single status card with one progress bar per configured model and a unified "Download All Models" action, switching to an active offline-ready state once all models are cached.

## User Stories

1. As a user, I want to see all required local AI models (`Gemma 4 Vision` and `EmbeddingGemma 2`) listed in a single status card, so that I understand what will be downloaded to my device.
2. As a user, I want to click a single "Download All Models" button to download all required models in parallel, so that setup takes as little time as possible.
3. As a user, I want to see an independent progress bar and status badge (`Ready`, percentage, `Cached`, or `Failed`) for each model, so that I can monitor each download separately and see clearly if one failed.
4. As a user, if one model finishes caching and another fails due to a network error, I want the completed model to remain cached and the button to offer a retry that only downloads the failed model, so that retrying does not re-download already-cached weights.
5. As a user, when I am offline and all models are already cached, I want the card to show an active offline-ready state, so that I know on-device inference and guardrails work without internet access.
6. As a user, when I am offline and one or more models are not yet cached, I want the download button to be disabled, so that I cannot trigger a download that is guaranteed to fail.
7. As a developer, I want feature services (such as the Gemma 4 engine and future guardrail service) to retrieve their model's local `blob:` URL by passing a typed `AiModelId`, so that consumers are decoupled from Hugging Face URLs and Cache Storage keys.
8. As a developer, I want the model downloader UI to iterate over the configured model catalog dynamically, so that adding or removing an on-device model requires updating the catalog rather than rewriting UI templates.

## Implementation Decisions

- **AI Model Catalog & Typed Model IDs**:
  - Define an `as const` constant map `AI_MODEL_IDS` (`GEMMA_4: 'gemma-4'`, `EMBEDDING_GEMMA_2: 'embedding-gemma-2'`) and derive `AiModelId` as a string-literal union type rather than a TypeScript `enum`, matching existing union conventions in the codebase.
  - Keep the catalog minimal as `AI_MODEL_URLS: Record<AiModelId, string>` (`id -> url` only, with no `name` or `description` metadata).
  - Define `AiModelCacheItem` as `{ id: AiModelId; state: CacheState }`.
- **Multi-Model Cache Service**:
  - Replace the single `#state` signal with a signal holding `Record<AiModelId, CacheState>`, and extend `CacheStatus` to `'not-downloaded' | 'downloading' | 'cached' | 'error'` (with `createErrorState()` returning `{ status: 'error', progress: 0 }`).
  - Expose read-only computed signals: `models` (`AiModelCacheItem[]`), `allCached`, `isAnyDownloading`, and `hasAnyError`.
  - Inspect all configured models in Cache Storage in parallel during startup initialization (falling back to `id` if `sha256` is unavailable).
  - `downloadModel(id)` looks up the model URL via `AI_MODEL_URLS[id]`, updates only that model's progress state during `FileProxyCache.loadFromURL`, and explicitly checks for a `null` return value—throwing an error and setting only that model's state to `'error'` (`progress: 0`) so failed downloads are never falsely marked `cached`.
  - `downloadAllModels()` filters configured model IDs to those not yet in `'cached'` state, runs `downloadModel(id)` for those pending models in parallel via `Promise.allSettled`, preserves any model that succeeded if another fails, and rejects if any model failed.
  - `getModelUrl(id = DEFAULT_MODEL_ID)` awaits startup initialization and returns the cached `blob:` URL for the requested `AiModelId` (or `null` if not cached).
- **Consumer & UI Updates**:
  - `GemmaEngineService` remains focused on `gemma-4`, passes `AI_MODEL_IDS.GEMMA_4` explicitly to `getModelUrl(...)`, and replaces `implements OnDestroy` + `ngOnDestroy()` with `DestroyRef.onDestroy(...)` in its constructor.
  - `ModelDownloaderService` exposes `models`, `isAllCached`, `isDownloading`, `hasError`, `isDownloadDisabled`, and `downloadAllModels()`.
  - `ModelDownloaderComponent` renders one outer card containing a dynamic `@for` list of linear progress bars (one per model, with `Ready` / `%` / `Cached` / `Failed` status pills), and a single action button (`DOWNLOAD ALL MODELS`, `RETRY DOWNLOAD` when `hasError()` is true, or `DOWNLOADING MODELS...`), transitioning to the active state only when `isAllCached()` is `true`.

## Testing Decisions

- Tests should verify external behavior through the highest practical seams without coupling to internal `FileProxyCache` chunking or private signal structures:
  - **Cache Service Seam**: Test startup cache inspection across multiple models, `downloadModel(id)` progress and `null`-return failure recovery, parallel `downloadAllModels()` preserving a cached model when another fails, and `getModelUrl(id)` returning `null` vs. a `blob:` URL.
  - **Engine Consumer Seam**: Verify `GemmaEngineService` requests `AI_MODEL_IDS.GEMMA_4` from the cache service.
  - **Downloader Service & Component Seams**: Verify `isAllCached`, `isDownloading`, `isDownloadDisabled` offline/online combinations, rendering an arbitrary number of model progress bars, and `startDownload()` delegating to `downloadAllModels()` while blocking concurrent clicks.
- Prior art: existing Vitest + Angular `TestBed` specs for `GemmaEngineService`, `ModelDownloaderService`, and `ModelDownloaderComponent`.

## Out of Scope

- Implementing the MediaPipe `DecisionMaker` guardrail service or integrating it into `HistoryInsightsChatComponent`.
- Per-model individual download buttons or download cancellation UI.
- Managing or evicting Cache Storage entries when a model URL changes.

## Further Notes

- `FileProxyCache.loadFromURL` keys Cache Storage by `SHA-256(url)`, so parallel calls for distinct model URLs do not collide.
- Running two `FileProxyCache.loadFromURL` calls concurrently opens up to 20 parallel 5 MB range requests (10 per model) and buffers chunks in memory prior to `Blob` assembly; sequential queuing can be swapped into `downloadAllModels()` later without changing any public interface if memory pressure is observed on low-RAM devices.
