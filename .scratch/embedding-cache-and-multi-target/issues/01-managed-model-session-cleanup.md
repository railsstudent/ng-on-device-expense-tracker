# 01: Extract `ManagedModelSession<T>` and Clean Up MediaPipe Services

**What to build:** Extract the duplicated MediaPipe WASM/WebGPU session lifecycle from `QueryGuardrailService` and `ExpenseEmbeddingService` into a shared `ManagedModelSession<T>` helper in `src/app/core/ai/` (using composition), wire both services to use it, and remove the remaining debug `console.log` in `ExpenseEmbeddingService`.

**Blocked by:** None.

**Status:** in-progress

## Implementation Details for Engineers

1. **Follow TDD (Red-Green-Refactor):**
   - Write `src/app/core/ai/managed-model-session.spec.ts` **first** (red) covering all lifecycle invariants before creating `managed-model-session.ts`.
   - Update `query-guardrail.service.spec.ts` and `expense-embedding.service.spec.ts` to verify behavior through each service's public interface (`evaluateQuery` and `findRelevantExpenses`).

2. **`ManagedModelSession<T>` (`src/app/core/ai/managed-model-session.ts`):**
   - **Direct mapping from existing services (`QueryGuardrailService` / `ExpenseEmbeddingService`):**

     | Existing (`QueryGuardrailService` / `ExpenseEmbeddingService`)    | `ManagedModelSession<T>`                                                                  |
     | :---------------------------------------------------------------- | :---------------------------------------------------------------------------------------- |
     | `#decisionMakerPromise` / `#universalEmbedderPromise`             | `#sessionPromise`                                                                         |
     | `#cachedModelPath`                                                | `#cachedModelPath`                                                                        |
     | `#activeEvaluations` / `#activeEmbeddings`                        | `#activeCount`                                                                            |
     | `#pendingClose`                                                   | `#pendingClose`                                                                           |
     | `constructor() { this.#destroyRef.onDestroy(...) }`               | `constructor(createSession) { this.#destroyRef.onDestroy(...) }` in `ManagedModelSession` |
     | `getValidDecisionMaker(id)` / `getValidUniversalEmbedder(id)`     | `#getValidSession(id)`                                                                    |
     | `closeActiveDecisionMaker()` / `closeActiveEmbedder()`            | `#closeActiveSession()`                                                                   |
     | `resetDecisionMakerState()` / `resetUniversalEmbedderState()`     | `#resetSessionState()`                                                                    |
     | `try { ... } finally { ... }` active-counter wrapper              | `this.withSession(modelId, (session) => ..., fallback)`                                   |
     | `initializeDecisionMaker(id)` / `initializeUniversalEmbedder(id)` | Passed into `new ManagedModelSession((id) => this.#initialize...(id))`                    |

   - Create `ManagedModelSession<T extends { close(): void }>`:
     - Declare `#createSession: (id: AiModelId) => Promise<T | null>` as a private field, accept `createSession: (id: AiModelId) => Promise<T | null>` in `constructor`, and assign `this.#createSession = createSession;` (do not use `readonly` on `#` fields).
     - Inject `DestroyRef` (`#destroyRef = inject(DestroyRef)`) and register `this.#destroyRef.onDestroy(() => void this.#closeActiveSession())` in the constructor.
     - Maintain private `#` backing fields:
       - `#sessionPromise: Promise<T | null> | null = null`
       - `#cachedModelPath: string | null = null`
       - `#activeCount = 0`
       - `#pendingClose = false`
     - Expose `async withSession<R>(modelId: AiModelId, fn: (session: T) => Promise<R>, fallback: R): Promise<R>`:
       - **Important race-condition fix:** Increment `#activeCount` _before_ awaiting `#getValidSession(modelId)` so that an in-flight `#closeActiveSession()` triggered during async initialization sets `#pendingClose = true` instead of closing the session prematurely.
       - If `#getValidSession(modelId)` returns `null`, return `fallback`.
       - In `finally`, decrement `#activeCount` (`Math.max(0, #activeCount - 1)`); if `#activeCount === 0 && #pendingClose`, reset `#pendingClose = false` and `await this.#closeActiveSession()`.
     - Keep `#getValidSession(modelId)` (`#cachedModelPath !== AI_MODEL_URLS[modelId]` triggers `#closeActiveSession()` before calling `#createSession(modelId)`), `#closeActiveSession()`, and `#resetSessionState()` private inside `ManagedModelSession`.
   - Do **not** re-export `ManagedModelSession` from `src/app/core/ai/index.ts` (import directly from `@/core/ai/managed-model-session` to avoid pulling it into eager chunks alongside `AI_MODEL_IDS`).

3. **Refactor `QueryGuardrailService` (`src/app/core/guardrail/query-guardrail.service.ts`):**
   - Hold `#session = new ManagedModelSession<DecisionMaker>((id) => this.#initializeDecisionMaker(id));`.
   - Remove `#decisionMakerPromise`, `#cachedModelPath`, `#activeEvaluations`, `#pendingClose`, `getValidDecisionMaker`, `closeActiveDecisionMaker`, `resetDecisionMakerState`, and `DestroyRef` boilerplate.
   - Keep `initializeDecisionMaker(id)` as `#initializeDecisionMaker(id)`.
   - Implement `evaluateQuery(query)` using `this.#session.withSession(AI_MODEL_IDS.GUARDRAIL, ...)` while preserving `lastResult` signal updates and `isQuerySafeAndRelevant` fallback on `null`/error.

4. **Refactor `ExpenseEmbeddingService` (`src/app/core/embedding/expense-embedding.service.ts`):**
   - Hold `#session = new ManagedModelSession<UniversalEmbedder>((id) => this.#initializeUniversalEmbedder(id));`.
   - Remove `#universalEmbedderPromise`, `#cachedModelPath`, `#activeEmbeddings`, `#pendingClose`, `getValidUniversalEmbedder`, `closeActiveEmbedder`, `resetUniversalEmbedderState`, and `DestroyRef` boilerplate.
   - Keep `initializeUniversalEmbedder(id)` as `#initializeUniversalEmbedder(id)`.
   - Implement `findRelevantExpenses` using `this.#session.withSession(AI_MODEL_IDS.EXPENSE_EMBEDDER, ...)`.
   - Remove the remaining `console.log('cosine similarity', windowText, similarity);` on line 88.

5. **Conventions (`AGENTS.md`):**
   - Use `#` private fields, `@/` path aliases in all `.ts` and `.spec.ts` files, and keep all public interfaces minimal (`evaluateQuery` + `lastResult` on `QueryGuardrailService`; `findRelevantExpenses` on `ExpenseEmbeddingService`).

## TDD Test Cases to Write First

- `managed-model-session.spec.ts`:
  - Single-flight initialization: concurrent `withSession` calls invoke `createSession` only once.
  - Returns `fallback` without throwing when `createSession` returns `null`, and resets state so a later call retries.
  - Resets state when `createSession` rejects.
  - Closes old session and re-creates when `AI_MODEL_URLS[modelId]` changes.
  - Defers `session.close()` if `DestroyRef` fires while `withSession` is in-flight (including during async `createSession`), closing only after `withSession` completes.

## Acceptance Criteria

- [ ] `ManagedModelSession<T>` exists in `src/app/core/ai/managed-model-session.ts` and is imported directly from `@/core/ai/managed-model-session` (not exported from `src/app/core/ai/index.ts`).
- [ ] `QueryGuardrailService` and `ExpenseEmbeddingService` both compose `ManagedModelSession` with no duplicated `#active*` / `#pendingClose` / `closeActive*` boilerplate.
- [x] Debug `console.log` in `expense-embedding.service.ts` is removed.
- [ ] All unit tests in `managed-model-session.spec.ts`, `query-guardrail.service.spec.ts`, and `expense-embedding.service.spec.ts` pass and lint clean.

## Comments
