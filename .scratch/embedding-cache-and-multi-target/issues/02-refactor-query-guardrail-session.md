# 02: Refactor `QueryGuardrailService` to Use `ManagedModelSession`

**What to build:** Replace the duplicated MediaPipe session lifecycle boilerplate in `QueryGuardrailService` with `ManagedModelSession<DecisionMaker>`.

**Blocked by:** `01-managed-model-session.md`.

**Status:** done

## Implementation Details for Engineers

1. **Follow TDD:**
   - Run `src/app/core/guardrail/query-guardrail.service.spec.ts` before and after refactoring to verify behavior at the public seam (`evaluateQuery` + `lastResult()`).

2. **Refactor `QueryGuardrailService` (`src/app/core/guardrail/query-guardrail.service.ts`):**
   - Import `ManagedModelSession` directly from `@/core/ai/managed-model-session`.
   - Hold `#session = new ManagedModelSession<DecisionMaker>((id) => this.initializeDecisionMaker(id));`.
   - Remove `#destroyRef`, `#decisionMakerPromise`, `#cachedModelPath`, `#activeEvaluations`, `#pendingClose`, `constructor()` `onDestroy`, `getValidDecisionMaker`, `closeActiveDecisionMaker`, and `resetDecisionMakerState`.
   - Keep `private async initializeDecisionMaker(id: AiModelId): Promise<DecisionMaker | null>` unchanged (using `private` keyword, no `#` prefix on methods).
   - Update `evaluateQuery(query: string)` / `private async resolveEvaluation(...)` to execute through `this.#session.withSession(AI_MODEL_IDS.GUARDRAIL, ...)` while preserving `lastResult` signal updates and `isQuerySafeAndRelevant` fallback when `DecisionMaker` is unavailable or throws.

## Acceptance Criteria

- [x] `QueryGuardrailService` delegates session lifecycle to `#session = new ManagedModelSession<DecisionMaker>(...)`.
- [x] No duplicated `#decisionMakerPromise` / `#activeEvaluations` / `#pendingClose` / `closeActiveDecisionMaker` boilerplate remains.
- [x] `src/app/core/guardrail/query-guardrail.service.spec.ts` passes and lints clean.

## Comments
