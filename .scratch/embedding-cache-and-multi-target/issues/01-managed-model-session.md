# 01: Extract `ManagedModelSession<T>` Lifecycle Helper

**What to build:** Implement `ManagedModelSession<T>` in `src/app/core/ai/managed-model-session.ts` to encapsulate lazy single-flight initialization, model-URL change invalidation, active-call reference counting, and `DestroyRef` deferred cleanup, and make `managed-model-session.spec.ts` pass.

**Blocked by:** None.

**Status:** in-progress

## Implementation Details for Engineers

1. **TDD Status (Already at RED):**
   - `src/app/core/ai/managed-model-session.spec.ts` is already written and failing at RED. Implement `ManagedModelSession<T>` until all 5 tests pass.

2. **`ManagedModelSession<T>` (`src/app/core/ai/managed-model-session.ts`):**
   - **Direct mapping from existing MediaPipe services:**

     | Existing (`QueryGuardrailService` / `ExpenseEmbeddingService`)                                                   | `ManagedModelSession<T>`                                                                                                                                               |
     | :--------------------------------------------------------------------------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
     | `#decisionMakerPromise` / `#universalEmbedderPromise`                                                            | `#sessionPromise`                                                                                                                                                      |
     | `#cachedModelPath`                                                                                               | `#cachedModelPath`                                                                                                                                                     |
     | `#activeEvaluations` / `#activeEmbeddings`                                                                       | `#activeCount`                                                                                                                                                         |
     | `#pendingClose`                                                                                                  | `#pendingClose`                                                                                                                                                        |
     | `constructor() { this.#destroyRef.onDestroy(...) }`                                                              | `constructor(createSessionCallback: CreateSessionFn<T>) { this.#createSession = createSessionCallback; this.#destroyRef.onDestroy(() => this.closeActiveSession()); }` |
     | `private async getValidDecisionMaker(id)` / `private async getValidUniversalEmbedder(id)`                        | `private async getValidSession(id)`                                                                                                                                    |
     | `private async closeActiveDecisionMaker(): Promise<void>` / `private async closeActiveEmbedder(): Promise<void>` | `private async closeActiveSession(): Promise<void>`                                                                                                                    |
     | `private resetDecisionMakerState(): void` / `private resetUniversalEmbedderState(: void`                         | `private resetSessionState(): void`                                                                                                                                    |

   - Define `type CreateSessionFn<T> = (id: AiModelId) => Promise<T | null>;` and `export class ManagedModelSession<T extends { close(): void }>`:
     - Private `#` fields (do **not** use `readonly` on `#` fields):
       - `#destroyRef = inject(DestroyRef)`
       - `#createSession: CreateSessionFn<T> | null = null`
       - `#sessionPromise: Promise<T | null> | null = null`
       - `#cachedModelPath: string | null = null`
       - `#activeCount = 0`
       - `#pendingClose = false`
     - `constructor(createSessionCallback: CreateSessionFn<T>)`:
       - Assign `this.#createSession = createSessionCallback;`
       - Register `this.#destroyRef.onDestroy(() => this.closeActiveSession());`
     - Expose `async withSession<R>(modelId: AiModelId, fn: (session: T) => Promise<R>, fallback: R): Promise<R>`:
       - Increment `#activeCount` _before_ awaiting `this.getValidSession(modelId)` so an in-flight `this.closeActiveSession()` triggered during async initialization sets `#pendingClose = true` instead of closing prematurely.
       - If `this.getValidSession(modelId)` returns `null`, return `fallback`.
       - In `finally`, decrement `#activeCount` (`Math.max(0, #activeCount - 1)`); if `#activeCount === 0 && #pendingClose`, reset `#pendingClose = false` and `await this.closeActiveSession()`.
     - Private methods (use `private` keyword, **no `#` prefix on methods**):
       - `private async getValidSession(id: AiModelId): Promise<T | null>`: checks `#cachedModelPath !== AI_MODEL_URLS[id]` (calling `await this.closeActiveSession()` if changed), lazily invokes `this.#createSession(id)`, and calls `this.resetSessionState()` on `null` or error.
       - `private async closeActiveSession(): Promise<void>`: defers via `#pendingClose = true` when `#activeCount > 0`, otherwise awaits `#sessionPromise`, calls `session.close()`, and resets state in `finally`.
       - `private async resetSessionState(): Promise<void>`: resets `#sessionPromise = null` and `#cachedModelPath = null`.
   - Do **not** re-export `ManagedModelSession` from `src/app/core/ai/index.ts` (callers import directly from `@/core/ai/managed-model-session` to avoid pulling it into eager chunks).

## Acceptance Criteria

- [ ] `ManagedModelSession<T>` exists in `src/app/core/ai/managed-model-session.ts` and is not re-exported from `src/app/core/ai/index.ts`.
- [ ] Private fields use `#` (without `readonly`), and private methods use the `private` keyword (without `#`).
- [ ] All 5 tests in `src/app/core/ai/managed-model-session.spec.ts` pass and lint clean.

## Comments
