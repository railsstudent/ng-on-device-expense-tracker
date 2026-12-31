# 03: Refactor `ExpenseEmbeddingService` to Use `ManagedModelSession`

**What to build:** Replace the duplicated MediaPipe session lifecycle boilerplate in `ExpenseEmbeddingService` with `ManagedModelSession<UniversalEmbedder>`.

**Blocked by:** `01-managed-model-session.md`.

**Status:** in-progress

## Implementation Details for Engineers

1. **Follow TDD:**
   - Run `src/app/core/embedding/expense-embedding.service.spec.ts` before and after refactoring to verify behavior at the public seam (`findRelevantExpenses`).

2. **Refactor `ExpenseEmbeddingService` (`src/app/core/embedding/expense-embedding.service.ts`):**
   - Import `ManagedModelSession` directly from `@/core/ai/managed-model-session`.
   - Hold `#session = new ManagedModelSession<UniversalEmbedder>((id) => this.initializeUniversalEmbedder(id));`.
   - Remove `#destroyRef`, `#universalEmbedderPromise`, `#cachedModelPath`, `#activeEmbeddings`, `#pendingClose`, `constructor()` `onDestroy`, `getValidUniversalEmbedder`, `closeActiveEmbedder`, and `resetUniversalEmbedderState`.
   - Keep `private async initializeUniversalEmbedder(id: AiModelId): Promise<UniversalEmbedder | null>` unchanged (using `private` keyword, no `#` prefix on methods).
   - Update `findRelevantExpenses(query: string, expenses: Expense[])` to execute through `this.#session.withSession(AI_MODEL_IDS.EXPENSE_EMBEDDER, ..., [])`.

## Acceptance Criteria

- [ ] `ExpenseEmbeddingService` delegates session lifecycle to `#session = new ManagedModelSession<UniversalEmbedder>(...)`.
- [ ] No duplicated `#universalEmbedderPromise` / `#activeEmbeddings` / `#pendingClose` / `closeActiveEmbedder` boilerplate remains.
- [ ] `src/app/core/embedding/expense-embedding.service.spec.ts` passes and lints clean.

## Comments
