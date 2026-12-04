# MediaPipe DecisionMaker for On-Device Query Guardrail

**Status**: accepted

We decided to replace the primary keyword/stemmer query guardrail (ADR 0009) with `@mediapipe/tasks-decision` (`DecisionMaker`) using `EmbeddingGemma 2` (`embedding-gemma-2`) and a prewarmed 3-way `ChoiceQuestion` (`relevant`, `off_topic`, `toxic`), while retaining `ai-safety.utils.ts` as a deterministic fallback.

## Considered Options

- **Deleting `ai-safety.utils.ts` vs. keeping it as fallback**: Keeping `ai-safety.utils.ts` ensures queries remain guarded if WebGPU is unavailable (`resolveDelegate()` returns `undefined` for `.litertlm`), `embedding-gemma-2` has not been cached yet, or WASM/WebGPU initialization fails.
- **2-way (`allowed` / `blocked`) vs. 3-way (`relevant` / `off_topic` / `toxic`) `ChoiceQuestion`**: Choosing a 3-way `ChoiceQuestion` allows the Signal Form `validateAsync` validator to surface distinct, actionable messages for toxic prompts versus off-topic prompts.
- **Synchronous `computed()` vs. Signal Forms `validateAsync`**: `DecisionMaker.evaluateChoice` is asynchronous; using Angular Signal Forms `validateAsync` integrates pending state, validation errors, and `< 3` character `minLength` short-circuiting natively into the form state.
