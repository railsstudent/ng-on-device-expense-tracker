# Multi-Model AI Cache Catalog Keyed by Typed Model ID

**Status**: accepted

We decided to replace the single-model `GEMMA_MODEL_URL` configuration with a minimal **AI Model Catalog** (`AI_MODEL_URLS: Record<AiModelId, string>`) keyed by an `as const` `AI_MODEL_IDS` union (`AiModelId`), and to execute parallel multi-model downloads via `Promise.allSettled` with explicit `null`-return guards around `FileProxyCache.loadFromURL`.

## Considered Options

- **TypeScript `enum` vs. `as const` `AI_MODEL_IDS` + union type**: We chose `as const` constants paired with a string-literal union `AiModelId` (`'gemma-4' | 'embedding-gemma-2'`) to match existing union conventions (`CacheStatus`), avoid runtime `enum` overhead, and keep `Record<AiModelId, CacheState>` indexing seamless.
- **`Promise.all` vs. `Promise.allSettled` in `downloadAllModels()`**: We chose `Promise.allSettled` and filter out models already in `'cached'` state before starting. If one model fails while another succeeds, the completed model stays `'cached'` and the failed model transitions to `'error'` (`0%`) via `CacheStatus = 'not-downloaded' | 'downloading' | 'cached' | 'error'`, so retrying only downloads the failed/missing model(s) without re-reading or re-downloading already-cached weights.
- **Swallowing vs. guarding `FileProxyCache` `null` returns**: `FileProxyCache.loadFromURL` catches fetch errors internally and resolves to `null` rather than rejecting. Checking `if (!localBlobUrl)` and throwing ensures failed downloads transition only that model's state to `'error'` instead of falsely marking it `'cached'`.

## Consequences

- Feature services (`GemmaEngineService`, and future guardrail services) retrieve weights by `AiModelId` without knowing Hugging Face URLs or Cache Storage keys.
- Concurrent `downloadAllModels()` calls rely on `FileProxyCache` keying Cache Storage by `SHA-256(url)`, which avoids cache collisions but opens up to 10 parallel HTTP range requests per active model.
