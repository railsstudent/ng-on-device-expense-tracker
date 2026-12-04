# 03: `GemmaEngineService` `ModelId` & `DestroyRef` Refactor

**What to build:** Keep `GemmaEngineService` focused solely on `gemma-4`, update it to request `AI_MODEL_IDS.GEMMA_4` explicitly from `AiModelCacheService`, and replace `implements OnDestroy` + `async ngOnDestroy()` with `DestroyRef.onDestroy(...)` in the constructor.

**Blocked by:** 01: Multi-Model Catalog & `AiModelCacheService` (can run in parallel with 02).

**Status:** ready-for-agent

## Implementation Details for Engineers

1. **Explicit `AiModelId` Lookup:**
   - In `initializeEngine()`, call `await cacheService.getModelUrl(AI_MODEL_IDS.GEMMA_4)` instead of `cacheService.getModelUrl()`.
2. **Replace `OnDestroy` with `DestroyRef`:**
   - Remove `implements OnDestroy` and `async ngOnDestroy()` from `GemmaEngineService`.
   - Inject `DestroyRef` (`readonly #destroyRef = inject(DestroyRef);`) and register cleanup in the constructor:
     ```ts
     constructor() {
       this.#destroyRef.onDestroy(() => {
         void this.deleteEngine();
       });
     }
     ```
3. **Update Unit Tests:**
   - Update `GemmaEngineService` spec to assert `getModelUrl` is called with `AI_MODEL_IDS.GEMMA_4`.
   - Verify `DestroyRef` teardown calls `deleteEngine()` / `engine.delete()` when the test injector is destroyed.

## Acceptance Criteria

- [ ] `GemmaEngineService` calls `cacheService.getModelUrl(AI_MODEL_IDS.GEMMA_4)`.
- [ ] `GemmaEngineService` no longer implements `OnDestroy` or defines `ngOnDestroy()`, and instead registers `deleteEngine()` via `DestroyRef.onDestroy(...)` in its constructor.
- [ ] `GemmaEngineService` unit tests pass, along with `npm run lint`, `npm run test:once`, and `npm run build`.

## Comments
