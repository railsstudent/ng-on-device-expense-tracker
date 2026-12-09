# 01: Bundle and Load LiteRT-LM WASM Locally for Offline Support

**What to build:** Serve `@litert-lm/core` WASM runtime files as local app assets cached by the Angular service worker, and load them via `loadLiteRtLm(...)` in `GemmaEngineService` before calling `Engine.create(...)` so Gemma 4 inference works completely offline without hitting `cdn.jsdelivr.net`.

**Blocked by:** None (can start immediately).

**Status:** done

## Bug Context & Root Cause

When offline—even with Gemma 4 weights cached in Cache Storage—initializing the engine fails with:

```text
gemma-engine.service.ts:38 Error initializing LiteRT-LM engine:
Event {isTrusted: true, type: 'error', target: script, currentTarget: script, eventPhase: 2, …}
insight.service.ts:137 Error priming Gemma 4 context:
Event {isTrusted: true, type: 'error', target: script, currentTarget: script, eventPhase: 2, …}
history-insights.component.ts:116 Error consuming Gemma insight stream:
Event {isTrusted: true, type: 'error', target: script, currentTarget: script, eventPhase: 2, …}
```

**Why:**

1. `GemmaEngineService.initializeEngine()` calls `Engine.create(...)` without calling `loadLiteRtLm(path)` first.
2. Inside `@litert-lm/core/dist/engine.js`, `Engine.create(...)` calls `getOrLoadGlobalLiteRtLm()`.
3. Because no custom path was provided, `getOrLoadGlobalLiteRtLm()` falls back to `LiteRtLm.DEFAULT_WASM_PATH` (`'https://cdn.jsdelivr.net/npm/@litert-lm/core@0.15.0/wasm'`).
4. `load()` appends the detected WASM loader script filename (e.g., `litertlm_wasm_internal.js` or a `compat`/`asyncify` variant) and injects a `<script>` tag pointing to `cdn.jsdelivr.net`.
5. When offline, the browser cannot reach `cdn.jsdelivr.net` and `ngsw-config.json` only caches local `/wasm/**` and `/wasm-retrieval/**` assets, causing the `<script>` tag to reject with `Event {type: 'error', target: script}`. The errors in `insight.service.ts:137` and `history-insights.component.ts:116` are downstream rejections from `getEngine()`.

## Implementation Steps

1. **Copy `@litert-lm/core/wasm` assets in `angular.json`:**
   - Under `projects.ng-on-device-expense-tracker.architect.build.options.assets`, add an entry mirroring `@mediapipe/tasks-decision/wasm` and `@mediapipe/tasks-retrieval/wasm`:
     ```json
     {
       "glob": "**/*",
       "input": "node_modules/@litert-lm/core/wasm",
       "output": "/wasm-litertlm"
     }
     ```

2. **Cache `/wasm-litertlm/**` in `ngsw-config.json`:**
   - In the `assets` group (`installMode: "lazy"`, `updateMode: "prefetch"`), add `"/wasm-litertlm/**"` to `resources.files` alongside `"/wasm/**"` and `"/wasm-retrieval/**"`.
   - Note: The `.wasm` files in `node_modules/@litert-lm/core/wasm` are ~20–32 MB each, so keeping them in the `lazy` asset group (rather than `prefetch` in `app`) avoids blocking initial app install while ensuring they are cached once fetched.

3. **Extract shared `resolveWasmPath` helper (`src/app/core/ai/wasm-path.util.ts`):**
   - Mirror `src/app/core/ai/ai-delegate.util.ts` by creating `resolveWasmPath(wasmDir: string, win: Window | null): string`:
     ```ts
     export function resolveWasmPath(wasmDir: string, win: Window | null): string {
       const baseUri = win?.document?.baseURI;
       return baseUri ? new URL(wasmDir, baseUri).href : wasmDir;
     }
     ```
   - Replace the duplicated `baseURI` + `new URL(...)` logic in `src/app/core/embedding/expense-embedding.service.ts` and `src/app/core/guardrail/query-guardrail.service.ts` with `resolveWasmPath(WASM_DIR, this.#window)`.

4. **Load local LiteRT-LM WASM in `GemmaEngineService` (`src/app/core/ai/gemma-engine.service.ts`):**
   - Import `WINDOW` from `@/core/tokens/window.const`, `resolveWasmPath` from `@/core/ai/wasm-path.util`, and `import type { Engine } from '@litert-lm/core'`.
   - Remove `{ prefetch: onIdle }` from `injectAsync(...)` for `AiModelCacheService` so it is not downloaded during idle time before Gemma 4 is actually needed (protecting Lighthouse scores).
   - Define `const WASM_DIR = 'wasm-litertlm';` (no leading slash so `new URL(WASM_DIR, baseUri)` resolves correctly on subpath deployments like GitHub Pages).
   - Inside `initializeEngine()`:
     - Dynamically import `const { Engine: LiteRtEngine, hasGlobalLiteRtLmPromise, loadLiteRtLm } = await import('@litert-lm/core');` so `@litert-lm/core` stays in a lazy chunk.
     - Resolve `const wasmPath = resolveWasmPath(WASM_DIR, this.#window);`.
     - If `!hasGlobalLiteRtLmPromise()`, call `await loadLiteRtLm(wasmPath);`.
     - Proceed with `LiteRtEngine.create(...)` as before.

5. **Update unit tests (`src/app/core/ai/gemma-engine.service.spec.ts`):**
   - Provide `WINDOW` (from `@/core/tokens/window.const`) in `TestBed.configureTestingModule` (matching `expense-embedding.service.spec.ts` / `query-guardrail.service.spec.ts`).
   - Mock `hasGlobalLiteRtLmPromise` and `loadLiteRtLm` from `@litert-lm/core`.
   - Verify that `loadLiteRtLm` is called with the resolved `wasm-litertlm` URL before `Engine.create(...)` when `hasGlobalLiteRtLmPromise()` returns `false`, skipped when it returns `true`, and falls back to `'wasm-litertlm'` when `WINDOW` is `null`.

6. **Verify offline behavior:**
   - Run a production build (`npm run build`) and serve it locally (e.g., `npm run preview`), load the page online so the service worker caches `/wasm-litertlm/**` and Gemma 4 weights are cached, then switch DevTools Network to **Offline** and confirm Gemma 4 insights initialize and stream without `script` load errors.

## Acceptance Criteria

- [x] `angular.json` copies `node_modules/@litert-lm/core/wasm` to `/wasm-litertlm`.
- [x] `ngsw-config.json` includes `"/wasm-litertlm/**"` in the `assets` asset group.
- [x] `resolveWasmPath` in `src/app/core/ai/wasm-path.util.ts` is shared across `ExpenseEmbeddingService`, `QueryGuardrailService`, and `GemmaEngineService`.
- [x] `GemmaEngineService` calls `loadLiteRtLm(wasmPath)` (resolved via `resolveWasmPath`) before `Engine.create(...)` when `!hasGlobalLiteRtLmPromise()`.
- [x] No network requests are made to `cdn.jsdelivr.net` when initializing Gemma 4.
- [x] Gemma 4 insights initialize and stream successfully in Offline mode after assets and weights are cached.
- [x] `gemma-engine.service.spec.ts` tests pass and `npm run lint` / `npm run build` succeed.

## Comments

- **2026-12-09:** Updated Step 4 to dynamically import `@litert-lm/core` (`Engine`, `hasGlobalLiteRtLmPromise`, `loadLiteRtLm`) inside `initializeEngine()` and remove `{ prefetch: onIdle }` from `injectAsync(...)` so `AiModelCacheService` isn't prefetched before needed (avoiding Lighthouse score impact).
