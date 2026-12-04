# 01: Multi-Model Catalog & `AiModelCacheService`

**What to build:** Replace the single-model URL and state in the AI caching layer with a minimal typed **AI Model Catalog** (`AI_MODEL_URLS: Record<AiModelId, string>`) keyed by `AiModelId`, so `AiModelCacheService` inspects all models on startup, downloads missing/failed models in parallel, handles partial failures with an explicit `'error'` state, and serves `blob:` URLs by `AiModelId`.

**Blocked by:** None (can start immediately).

**Status:** ready-for-agent

## Implementation Details for Engineers

1. **Extend `CacheStatus` & State Helpers:**
   - Update `CacheStatus` to `'not-downloaded' | 'downloading' | 'cached' | 'error'`.
   - Add `createErrorState(): CacheState` returning `{ status: 'error', progress: 0 }`.
2. **Define Minimal AI Model Catalog (`AI_MODEL_IDS`, `AI_MODEL_URLS`, `AiModelCacheItem`):**
   - Use `as const` constants rather than an `enum` (per ADR 0014):
     ```ts
     export const AI_MODEL_IDS = {
       GEMMA_4: 'gemma-4',
       EMBEDDING_GEMMA_2: 'embedding-gemma-2',
     } as const;

     export type AiModelId = (typeof AI_MODEL_IDS)[keyof typeof AI_MODEL_IDS];

     export const AI_MODEL_URLS: Record<AiModelId, string> = {
       [AI_MODEL_IDS.GEMMA_4]:
         'https://huggingface.co/litert-community/gemma-4-E2B-it-litert-lm/resolve/main/gemma-4-E2B-it-web.litertlm',
       [AI_MODEL_IDS.EMBEDDING_GEMMA_2]:
         'https://huggingface.co/litert-community/embeddinggemma-2-text-270m-litert-lm/resolve/main/embeddinggemma-2-text-270m.litertlm',
     };
     ```
   - Define `AiModelCacheItem` as:
     ```ts
     export interface AiModelCacheItem {
       id: AiModelId;
       state: CacheState;
     }
     ```
3. **Update `AiModelCacheService`:**
   - Replace `#state` with `#states = signal<Record<AiModelId, CacheState>>(...)` initialized to `createNotDownloadedState()` for every key in `AI_MODEL_URLS`.
   - Expose read-only computed signals: `models` (`AiModelCacheItem[]`), `allCached`, `isAnyDownloading`, and `hasAnyError`.
   - In `checkInitialCacheState()`, check all entries in `AI_MODEL_URLS` in parallel (`Promise.all`) against Cache Storage (`sha256(url, window) ?? id`).
   - In `downloadModel(id = DEFAULT_MODEL_ID)`:
     - Await `#initPromise`, look up `AI_MODEL_URLS[id]`, short-circuit if already `'cached'` and `getModelUrl(id)` returns non-null.
     - Set only `[id]` to `createDownloadingState(0)` and update `[id]` on progress callbacks.
     - Guard against `FileProxyCache.loadFromURL` returning `null` (which it does on network/404 failure instead of throwing): if `!localBlobUrl`, throw an `Error`.
     - On catch, set only `[id]` to `createErrorState()` and rethrow.
   - In `downloadAllModels()`:
     - Filter `Object.keys(AI_MODEL_URLS) as AiModelId[]` to models whose status is not `'cached'` so retries only download failed/un-cached models without re-assembling `Blob`s for already-cached models.
     - Execute `Promise.allSettled(pendingIds.map((id) => this.downloadModel(id)))`; if any settled result is `'rejected'`, throw the first rejection reason.
   - In `getModelUrl(id = DEFAULT_MODEL_ID)`:
     - Await `#initPromise`, return `null` if not `'cached'`, otherwise call `FileProxyCache.loadFromURL(AI_MODEL_URLS[id])`.

## Acceptance Criteria

- [ ] `CacheStatus` includes `'error'` and `createErrorState()` returns `{ status: 'error', progress: 0 }`.
- [ ] `AI_MODEL_IDS`, `AiModelId`, `AI_MODEL_URLS` (`id -> url` only), and `AiModelCacheItem` (`{ id, state }`) are defined for `gemma-4` and `embedding-gemma-2`.
- [ ] `AiModelCacheService` inspects all configured models on startup in parallel and exposes `models`, `allCached`, `isAnyDownloading`, and `hasAnyError`.
- [ ] `downloadModel(id)` throws and sets only that model to `'error'` when `FileProxyCache.loadFromURL` returns `null`.
- [ ] `downloadAllModels()` skips already-cached models, runs pending downloads in parallel via `Promise.allSettled`, preserves cached models on partial failure, and rejects if any download failed.
- [ ] `getModelUrl(id)` returns the cached `blob:` URL for the requested `AiModelId` (or `null` if not cached).
- [ ] Unit tests for `AiModelCacheService` cover all behaviors above and pass.

## Comments
