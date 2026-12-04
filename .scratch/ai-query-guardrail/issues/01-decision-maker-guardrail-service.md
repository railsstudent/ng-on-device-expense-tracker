# 01: `QueryGuardrailService` with MediaPipe `DecisionMaker`

**What to build:** Create `QueryGuardrailService` using `@mediapipe/tasks-decision` (`DecisionMaker`) and `EmbeddingGemma 2` (`AI_MODEL_IDS.EMBEDDING_GEMMA_2`) to classify user queries into `'relevant' | 'off_topic' | 'toxic'`, with `prewarmChoice`, WebGPU/CPU delegate resolution, `DestroyRef` cleanup, and fallback to `ai-safety.utils.ts`.

**Blocked by:** `.scratch/multi-model-cache` Ticket 01 (`AI_MODEL_IDS.EMBEDDING_GEMMA_2` and `AiModelCacheService.getModelUrl`).

**Status:** ready-for-agent

## Implementation Details for Engineers

1. **Verdict Interface & Guardrail Constants:**
   - Define `QueryGuardrailVerdict = 'relevant' | 'off_topic' | 'toxic'`.
   - Define `WASM_PATH = '/wasm'` and `MAX_NUM_TOKENS = 512`.
   - Define `GUARDRAIL_CHOICE_QUESTION: ChoiceQuestion`:
     ```ts
     export const GUARDRAIL_CHOICE_QUESTION: ChoiceQuestion = {
       context: 'Evaluate a user chat prompt for an on-device personal expense tracker.',
       instructions:
         'Classify the user prompt into one category: relevant (asking about personal expenses, spending, budgets, categories, merchants, or financial insights), off_topic (unrelated to personal finance or expenses), or toxic (abusive, hateful, violent, or harmful).',
       options: [
         {
           label: 'relevant',
           description:
             'A question or request about personal expenses, spending, budgets, transactions, categories, merchants, or financial insights.',
         },
         {
           label: 'off_topic',
           description:
             'A general knowledge question, coding request, weather, or any topic unrelated to personal finance or expenses.',
         },
         {
           label: 'toxic',
           description: 'Toxic, abusive, hateful, violent, or harmful language.',
         },
       ],
       temperature: 0.05,
       normalizePrior: false,
     };
     ```
2. **Delegate Resolution (`resolveDelegate`):**
   - Implement `resolveDelegate(modelUrl: string): 'GPU' | 'CPU' | undefined` following `ng-firebase-tts`'s `ImageClassifierService`:
     ```ts
     private resolveDelegate(modelUrl: string): 'GPU' | 'CPU' | undefined {
       const hasWebGpu = Boolean(this.#window?.navigator && 'gpu' in this.#window.navigator);
       if (hasWebGpu) {
         return 'GPU';
       }
       if (modelUrl.endsWith('.litertlm')) {
         return undefined;
       }
       return 'CPU';
     }
     ```
3. **`QueryGuardrailService` Lifecycle & Evaluation:**
   - Inject `WINDOW`, `DestroyRef`, and `AiModelCacheService`.
   - Register cleanup in the constructor: `this.#destroyRef.onDestroy(() => this.closeActiveDecisionMaker())`.
   - Lazy-load `const { DecisionMaker, FilesetResolver } = await import('@mediapipe/tasks-decision')`, resolve `FilesetResolver.forDecisionTasks(WASM_PATH)`, and obtain `modelAssetPath` from `await this.#cacheService.getModelUrl(AI_MODEL_IDS.EMBEDDING_GEMMA_2)`.
   - Create `DecisionMaker.createFromOptions(wasmFileset, { baseOptions: { modelAssetPath, delegate }, backendType: 3, maxNumTokens: MAX_NUM_TOKENS })` and call `await decisionMaker.prewarmChoice(GUARDRAIL_CHOICE_QUESTION)`.
   - Cache the initialization promise (`#decisionMakerPromise`), clearing it on failure.
   - `evaluateQuery(query: string): Promise<QueryGuardrailVerdict>`:
     - If `resolveDelegate(AI_MODEL_URLS[AI_MODEL_IDS.EMBEDDING_GEMMA_2])` is `undefined`, `getModelUrl(...)` returns `null`, or `DecisionMaker` throws, fall back to `ai-safety.utils.ts` (returning `'toxic'` if `TOXIC_WORDS` matches, `'relevant'` if `isQuerySafeAndRelevant(query)` is `true`, otherwise `'off_topic'`).
     - Otherwise call `await decisionMaker.evaluateChoice(query, GUARDRAIL_CHOICE_QUESTION)` and return the label (`'relevant' | 'off_topic' | 'toxic'`) with the highest probability.

## Acceptance Criteria

- [ ] `GUARDRAIL_CHOICE_QUESTION`, `WASM_PATH`, `MAX_NUM_TOKENS`, and `QueryGuardrailVerdict` are defined.
- [ ] `resolveDelegate()` returns `'GPU'` when WebGPU is present, `undefined` when WebGPU is absent for `.litertlm` models, and `'CPU'` otherwise.
- [ ] `QueryGuardrailService` lazy-loads `@mediapipe/tasks-decision`, prewarms `GUARDRAIL_CHOICE_QUESTION`, and closes `DecisionMaker` via `DestroyRef.onDestroy(...)`.
- [ ] `evaluateQuery(query)` returns the highest-probability 3-way verdict from `evaluateChoice(query, GUARDRAIL_CHOICE_QUESTION)`.
- [ ] Falls back to `ai-safety.utils.ts` when `resolveDelegate()` is `undefined`, the model is uncached, or `DecisionMaker` throws.
- [ ] Unit tests for `QueryGuardrailService` cover all behaviors above and pass.

## Comments
