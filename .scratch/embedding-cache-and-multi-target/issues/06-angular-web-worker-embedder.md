# 06: Angular Module Web Worker Embedder with Main-Thread Fallback

**What to build:** Offload `UniversalEmbedder` initialization and `embedText` calls into a long-lived Angular module Web Worker (`embed.worker.ts`) using `{ id, text }` messaging, falling back to the main-thread `ManagedModelSession<UniversalEmbedder>` for the remainder of the session if worker startup or WASM compilation fails.

**Blocked by:** `03-refactor-expense-embedding-session.md`, `04-multi-target-union-retrieval.md`.

**Status:** todo

## Implementation Details for Engineers

1. **Follow TDD (Red-Green-Refactor):**
   - Write unit tests **first** (red) for the worker client/adapter and `ExpenseEmbeddingService` fallback behavior (worker success, worker error -> main-thread fallback for rest of session without retrying broken worker, `DestroyRef` termination) before writing `embed.worker.ts` and wiring `ExpenseEmbeddingService`.

2. **Worker Message Contract (`src/app/core/embedding/interfaces/embed-worker.interface.ts`):**
   - Keep feature-scoped interfaces in `src/app/core/embedding/interfaces/` per `AGENTS.md`:
     - Init message: `{ type: 'init'; id: string; wasmPath: string; modelAssetBuffer: Uint8Array; delegate: 'GPU' | 'CPU' | undefined }` (transfer `modelAssetBuffer.buffer` if not shared, or copy).
     - Embed message: `{ type: 'embed'; id: string; text: string }`
     - Responses: `{ id: string; ok: true; vector?: Float32Array }` or `{ id: string; ok: false; error: string }`.

3. **Angular Module Web Worker (`src/app/core/embedding/embed.worker.ts`):**
   - Note: `window` and `document` are not available inside a Web Worker; `wasmPath`, `modelAssetBuffer`, and `delegate` are resolved on the main thread and passed in the `init` message.
   - Maintain a single `UniversalEmbedder | null` inside the worker.
   - Handle `init`: import `FilesetResolver` and `UniversalEmbedder` from `@mediapipe/tasks-retrieval`, call `FilesetResolver.forRetrievalTasks(wasmPath)` and `UniversalEmbedder.createFromOptions(...)`, reply `{ id, ok: true }`.
   - Handle `embed`: call `embedder.embedText(text)`, extract `embeddings[0].floatEmbedding` as `Float32Array`, reply `{ id, ok: true, vector }` (transferring `vector.buffer` as Transferable).
   - Wrap errors and reply `{ id, ok: false, error }`.

4. **Long-Lived Worker Host & Main-Thread Fallback in `ExpenseEmbeddingService`:**
   - Instantiate lazily on first use:
     ```ts
     new Worker(new URL('./embed.worker', import.meta.url), { type: 'module' });
     ```
   - Keep one long-lived worker instance across calls until `DestroyRef.onDestroy` terminates it (`worker.terminate()`).
   - Track `#workerDisabledForSession = false`:
     - If `typeof Worker === 'undefined'`, `new Worker(...)` throws, `worker.onerror` fires, or `init` fails (older Safari, WASM compile error), terminate the broken worker, set `#workerDisabledForSession = true`, and **fall back to the main-thread `ManagedModelSession<UniversalEmbedder>`** for the rest of the session without retrying the broken worker.
   - Extract an internal `embedText(text: string): Promise<Float32Array | null>` method that routes to the worker (or main-thread `ManagedModelSession` when `#workerDisabledForSession` is `true`).
   - Compute cosine similarity on `Float32Array` vectors (using `UniversalEmbedder.cosineSimilarity` or a shared pure `cosineSimilarity(a, b)` helper so scoring works identically whether vectors came from the worker or main thread).

5. **Conventions (`AGENTS.md`):**
   - Verify `angular.json` / `tsconfig.app.json` compiles `embed.worker.ts` cleanly (`@angular/build:application` supports `new Worker(new URL(..., import.meta.url), { type: 'module' })` natively).

## TDD Test Cases to Write First

- `expense-embedding.service.spec.ts`:
  - Uses mock `Worker` when available: sends `init` once, sends `{ type: 'embed', id, text }` for targets and windows, reuses the same worker across multiple `findRelevantExpenses` calls, and calls `worker.terminate()` on `DestroyRef.onDestroy`.
  - When `Worker` throws or emits an error / failed `init`: sets session fallback, uses main-thread `ManagedModelSession<UniversalEmbedder>` for that call and all subsequent calls in the same session (does not construct a second `Worker`).
  - When `typeof Worker === 'undefined'`: falls back cleanly to main-thread `ManagedModelSession`.

## Acceptance Criteria

- [ ] `src/app/core/embedding/embed.worker.ts` handles `init` and `{ id, text }` `embed` messages using `@mediapipe/tasks-retrieval`.
- [ ] `ExpenseEmbeddingService` keeps one long-lived module worker and terminates it on `DestroyRef.onDestroy`.
- [ ] Worker startup/WASM failure switches to the main-thread `ManagedModelSession` for the rest of the session without retrying the broken worker.
- [ ] All unit tests pass and `npm run build` bundles the worker cleanly.

## Comments
