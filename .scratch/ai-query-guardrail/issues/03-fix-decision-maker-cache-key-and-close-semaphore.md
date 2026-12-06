# 03: Fix `DecisionMaker` Cache Key & Evaluation-Close Semaphore

**What to fix:** Prevent `QueryGuardrailService` from closing an active or in-flight `DecisionMaker` WASM instance between debounced queries by storing the stable remote model URL (`AI_MODEL_URLS[AI_MODEL_IDS.EMBEDDING_GEMMA_2]`) in `#cachedModelPath` and guarding `closeActiveDecisionMaker()` with an `#activeEvaluations` / `#pendingClose` semaphore.

**Blocked by:** `01-decision-maker-guardrail-service.md` (done)

**Status:** done

## Root Cause Analysis

1. **Ephemeral `blob:` URLs triggered teardown on every query:**
   - `AiModelCacheService.getModelUrl()` delegates to `FileProxyCache.loadFromURL()` (`src/assets/FileProxyCache.min.js`), which reads cached shards from `CacheStorage`, creates a `new Blob(...)`, and calls `URL.createObjectURL(...)`.
   - `URL.createObjectURL()` mints a brand-new `blob:` UUID on every call even when the cached bytes are identical.
   - Because `getValidDecisionMaker(modelAssetPath)` stored that `blob:` URL in `this.#cachedModelPath`, `this.#cachedModelPath !== modelAssetPath` was `true` on every subsequent debounced query, calling `closeActiveDecisionMaker()` and tearing down the `DecisionMaker` while an earlier `evaluateChoice()` call was still running (`Error: Decision is already closed.` / `RuntimeError: memory access out of bounds`).
2. **Race condition between `evaluateChoice()` and `closeActiveDecisionMaker()`:**
   - Even after `#cachedModelPath` stores the stable source URL, `closeActiveDecisionMaker()` can still be invoked while an `evaluateChoice()` call is in-flight—either via `DestroyRef.onDestroy` or if the model URL is updated dynamically at runtime (e.g., via Firebase Remote Config).

## Implementation Details for Architect Review

Target file: `src/app/core/services/ai/query-guardrail.service.ts`

1. **Add semaphore state fields to `QueryGuardrailService`:**

   ```ts
   #decisionMakerPromise: Promise<DecisionMaker | null> | null = null;
   #cachedModelPath: string | null = null;
   #activeEvaluations = 0;
   #pendingClose = false;
   ```

2. **Track active evaluations and flush deferred close in `evaluateQuery()`:**

   ```ts
   async evaluateQuery(query: string): Promise<QueryGuardrailResult> {
     this.#activeEvaluations = this.#activeEvaluations + 1;
     try {
       const result = await this.resolveEvaluation(query);
       this.#lastResult.set(result);
       return result;
     } finally {
       this.#activeEvaluations = Math.max(0, this.#activeEvaluations - 1);
       if (this.#activeEvaluations === 0 && this.#pendingClose) {
         this.#pendingClose = false;
         await this.closeActiveDecisionMaker();
       }
     }
   }
   ```

3. **Compare and store the stable remote URL in `getValidDecisionMaker(modelAssetPath: string, id: AiModelId = AI_MODEL_IDS.EMBEDDING_GEMMA_2)`:**
   - Keep `modelAssetPath` (the `blob:` URL from `getModelUrl()`) for `initializeDecisionMaker(modelAssetPath, id)` / `DecisionMaker.createFromOptions()`.
   - Use `const modelUrl = AI_MODEL_URLS[id]` as the cache key in `#cachedModelPath` (and `this.resolveDelegate(AI_MODEL_URLS[id])` in `initializeDecisionMaker()`):

   ```ts
   private async getValidDecisionMaker(
     modelAssetPath: string,
     id: AiModelId = AI_MODEL_IDS.EMBEDDING_GEMMA_2,
   ): Promise<DecisionMaker | null> {
     const modelUrl = AI_MODEL_URLS[id];
     if (this.#decisionMakerPromise && this.#cachedModelPath !== modelUrl) {
       await this.closeActiveDecisionMaker();
     }

     if (!this.#decisionMakerPromise) {
       this.#cachedModelPath = modelUrl;
       this.#decisionMakerPromise = this.initializeDecisionMaker(modelAssetPath, id)
         .then((decisionMaker) => {
           if (!decisionMaker) {
             this.resetDecisionMakerState();
           }
           return decisionMaker;
         })
         .catch((error) => {
           this.resetDecisionMakerState();
           throw error;
         });
     }

     return this.#decisionMakerPromise;
   }
   ```

4. **Pass `id: AiModelId` into `initializeDecisionMaker(modelAssetPath: string, id: AiModelId)`:**
   - Import `AiModelId` from `@/core/consts/ai-model.const`.
   - Use `AI_MODEL_URLS[id]` when resolving the delegate instead of hardcoding `AI_MODEL_IDS.EMBEDDING_GEMMA_2`:

   ```ts
   private async initializeDecisionMaker(modelAssetPath: string, id: AiModelId): Promise<DecisionMaker | null> {
     const delegate = this.resolveDelegate(AI_MODEL_URLS[id]);
     if (!delegate) {
       return null;
     }

     const { DecisionMaker, FilesetResolver } = await import('@mediapipe/tasks-decision');
     const wasmFileset = await FilesetResolver.forDecisionTasks(WASM_PATH);

     const decisionMaker = await DecisionMaker.createFromOptions(wasmFileset, {
       baseOptions: {
         modelAssetPath,
         delegate,
       },
       backendType: DECISION_BACKEND_TYPE,
       maxNumTokens: MAX_NUM_TOKENS,
     });

     await decisionMaker.prewarmChoice(GUARDRAIL_CHOICE_QUESTION);

     return decisionMaker;
   }
   ```

5. **Defer `closeActiveDecisionMaker()` while evaluations are active:**

   ```ts
   private async closeActiveDecisionMaker(): Promise<void> {
     if (this.#activeEvaluations > 0) {
       this.#pendingClose = true;
       return;
     }

     if (!this.#decisionMakerPromise) {
       return;
     }

     try {
       const decisionMaker = await this.#decisionMakerPromise;
       if (decisionMaker) {
         decisionMaker.close();
       }
     } catch {
       // Ignore initialization or WASM teardown errors during cleanup
     } finally {
       this.resetDecisionMakerState();
     }
   }
   ```

## Unit Tests (`src/app/core/services/ai/query-guardrail.service.spec.ts`)

1. **Stable cache key across distinct `blob:` URLs:**
   - Mock `mockCacheService.getModelUrl` to return `'blob:http://localhost/uuid-1'` on the 1st call and `'blob:http://localhost/uuid-2'` on the 2nd call.
   - Call `evaluateQuery()` twice and assert `DecisionMaker.createFromOptions` was called **once** and `mockDecisionMaker.close` was **not** called.
2. **Deferred close on destroy during in-flight evaluation:**
   - Hold `mockDecisionMaker.evaluateChoice` open with a deferred promise, trigger `TestBed.resetTestingModule()` (or injector destroy) mid-evaluation, assert `mockDecisionMaker.close` has **not** been called yet, then resolve `evaluateChoice` and assert `mockDecisionMaker.close` is called after completion.

## Acceptance Criteria

- [x] `getValidDecisionMaker(modelAssetPath, id = AI_MODEL_IDS.EMBEDDING_GEMMA_2)` stores `AI_MODEL_URLS[id]` in `#cachedModelPath` so consecutive `evaluateQuery()` calls with different `blob:` URLs reuse the same `DecisionMaker` instance without closing or recreating it.
- [x] `evaluateQuery()` tracks `#activeEvaluations` (clamped at `0` with `Math.max(0, this.#activeEvaluations - 1)`) and flushes `#pendingClose` in `finally`.
- [x] `closeActiveDecisionMaker()` never calls `decisionMaker.close()` while `#activeEvaluations > 0`; instead it sets `#pendingClose = true` and closes once the last active evaluation finishes.
- [x] Targeted unit tests (`query-guardrail.service.spec.ts`) and ESLint pass with 0 errors.

## Verification

- `angular-cli` MCP `run_target` (`target: "test"`, `options: { include: ["src/app/core/services/ai/query-guardrail.service.spec.ts"] }`)
- `npx eslint src/app/core/services/ai/query-guardrail.service.ts src/app/core/services/ai/query-guardrail.service.spec.ts`

## Comments
