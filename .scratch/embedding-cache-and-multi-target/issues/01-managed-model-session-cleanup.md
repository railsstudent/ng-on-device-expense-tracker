# 01: Extract `ManagedModelSession<T>` and Clean Up MediaPipe Services

**What to build:** Extract the duplicated MediaPipe WASM/WebGPU session lifecycle from `QueryGuardrailService` and `ExpenseEmbeddingService` into a shared abstract base class `ManagedModelSession<T>` in `src/app/core/ai/`, have both services extend it, and remove the remaining debug `console.log` in `ExpenseEmbeddingService`.

**Blocked by:** None.

**Status:** todo

## Implementation Details for Engineers

1. **Follow TDD (Red-Green-Refactor):**
   - Write `src/app/core/ai/managed-model-session.spec.ts` **first** (red) covering all lifecycle invariants before creating `managed-model-session.ts`.
   - Update `query-guardrail.service.spec.ts` and `expense-embedding.service.spec.ts` to verify behavior through each service's public interface (`evaluateQuery` and `findRelevantExpenses`).

2. **`ManagedModelSession<T>` (`src/app/core/ai/managed-model-session.ts`):**
   - Create an abstract class `ManagedModelSession<T extends { close(): void }>`:
     - Inject `DestroyRef` (`#destroyRef = inject(DestroyRef)`) and register `this.#destroyRef.onDestroy(() => this.closeActiveSession())` in the constructor.
     - Maintain private `#` backing fields:
       - `#sessionPromise: Promise<T | null> | null = null`
       - `#cachedModelPath: string | null = null`
       - `#activeCount = 0`
       - `#pendingClose = false`
     - Expose `protected async withSession<R>(modelId: AiModelId, fn: (session: T) => Promise<R>, fallback: R): Promise<R>`:
       - **Important race-condition fix:** Increment `#activeCount` _before_ awaiting `getValidSession(modelId)` so that an in-flight `closeActiveSession()` triggered during async initialization sets `#pendingClose = true` instead of closing the session prematurely.
       - If `getValidSession(modelId)` returns `null`, return `fallback`.
       - In `finally`, decrement `#activeCount` (`Math.max(0, #activeCount - 1)`); if `#activeCount === 0 && #pendingClose`, reset `#pendingClose = false` and `await this.closeActiveSession()`.
     - Require subclasses to implement `protected abstract createSession(modelId: AiModelId): Promise<T | null>`.
     - Keep `getValidSession(modelId)` (`#cachedModelPath !== AI_MODEL_URLS[modelId]` triggers `closeActiveSession()` before re-creating), `closeActiveSession()`, and `resetSessionState()` private/protected inside `ManagedModelSession`.
   - Export `ManagedModelSession` from `src/app/core/ai/index.ts`.

3. **Refactor `QueryGuardrailService` (`src/app/core/guardrail/query-guardrail.service.ts`):**
   - Extend `ManagedModelSession<DecisionMaker>` (`super()` in constructor).
   - Remove `#decisionMakerPromise`, `#cachedModelPath`, `#activeEvaluations`, `#pendingClose`, `getValidDecisionMaker`, `closeActiveDecisionMaker`, `resetDecisionMakerState`, and `DestroyRef` boilerplate.
   - Rename `initializeDecisionMaker(id)` to `protected override createSession(id: AiModelId): Promise<DecisionMaker | null>`.
   - Implement `evaluateQuery(query)` using `this.withSession(AI_MODEL_IDS.GUARDRAIL, ...)` while preserving `lastResult` signal updates and `isQuerySafeAndRelevant` fallback on `null`/error.

4. **Refactor `ExpenseEmbeddingService` (`src/app/core/embedding/expense-embedding.service.ts`):**
   - Extend `ManagedModelSession<UniversalEmbedder>` (`super()` in constructor).
   - Remove `#universalEmbedderPromise`, `#cachedModelPath`, `#activeEmbeddings`, `#pendingClose`, `getValidUniversalEmbedder`, `closeActiveEmbedder`, `resetUniversalEmbedderState`, and `DestroyRef` boilerplate.
   - Rename `initializeUniversalEmbedder(id)` to `protected override createSession(id: AiModelId): Promise<UniversalEmbedder | null>`.
   - Implement `findRelevantExpenses` using `this.withSession(AI_MODEL_IDS.EXPENSE_EMBEDDER, ...)`.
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

- [ ] `ManagedModelSession<T>` exists in `src/app/core/ai/managed-model-session.ts` and is exported from `src/app/core/ai/index.ts`.
- [ ] `QueryGuardrailService` and `ExpenseEmbeddingService` both extend `ManagedModelSession` with no duplicated `#active*` / `#pendingClose` / `closeActive*` boilerplate.
- [ ] Debug `console.log` in `expense-embedding.service.ts` is removed.
- [ ] All unit tests in `managed-model-session.spec.ts`, `query-guardrail.service.spec.ts`, and `expense-embedding.service.spec.ts` pass and lint clean.

## Comments
