# Specification: MediaPipe DecisionMaker Query Guardrail

Status: ready-for-agent

## Problem Statement

The current query guardrail relies on static lists of toxic words and finance keywords paired with a Porter stemmer. Natural-language queries that express financial intent without matching those exact stemmed keywords are falsely rejected, while nuanced off-topic or toxic prompts can slip through.

## Solution

Introduce an on-device `QueryGuardrailService` powered by MediaPipe `DecisionMaker` (`@mediapipe/tasks-decision`) and `EmbeddingGemma 2` (`embedding-gemma-2`) to classify user queries into a 3-way verdict (`relevant`, `off_topic`, or `toxic`) in a single forward pass. Retain the existing keyword/stemmer utility as a fallback when WebGPU is unavailable, the model is not yet cached, or `DecisionMaker` fails. Wire the guardrail into `HistoryInsightsChatComponent` using Angular Signal Forms `validateAsync` (including the `< 3` character `minLength` check inside `validateAsync`) and display tailored error messages for `minLength`, `off_topic`, and `toxic` rejections.

## User Stories

1. As a user, I want natural-language questions about my expenses (even without exact keywords like "expense" or "spend") to pass the guardrail, so that I am not blocked from getting insights.
2. As a user, I want clearly different feedback when my prompt is too short, off-topic, or toxic, so that I understand why it was blocked and how to rephrase it.
3. As a user, I want the submit button disabled while the guardrail is validating or when the prompt is rejected, so that I do not waste WebGPU cycles on Gemma 4.
4. As a user on a browser without WebGPU or before `EmbeddingGemma 2` is cached, I want the guardrail to fall back to the lightweight keyword/stemmer check seamlessly, so that the chat input remains protected.

## Implementation Decisions

- **3-Way `ChoiceQuestion` (`GUARDRAIL_CHOICE_QUESTION`)**:
  - Evaluates `{ relevant, off_topic, toxic }` with `temperature: 0.05` and `normalizePrior: false`, prewarmed via `prewarmChoice(GUARDRAIL_CHOICE_QUESTION)`.
- **Delegate Resolution (`resolveDelegate`)**:
  - Returns `'GPU'` when WebGPU (`'gpu' in navigator`) is available.
  - Returns `undefined` when WebGPU is unavailable and the model URL/path ends with `.litertlm`.
  - Returns `'CPU'` otherwise.
- **`QueryGuardrailService` Lifecycle & Fallback**:
  - Lazy-loads `@mediapipe/tasks-decision` (`DecisionMaker`, `FilesetResolver`) and resolves `/wasm`.
  - Retrieves the cached `blob:` URL from `AiModelCacheService.getModelUrl(AI_MODEL_IDS.EMBEDDING_GEMMA_2)`.
  - Cleans up the active `DecisionMaker` via `DestroyRef.onDestroy(() => this.closeActiveDecisionMaker())`.
  - Falls back to `ai-safety.utils.ts` whenever `resolveDelegate()` returns `undefined`, the model URL is `null`, or `DecisionMaker` throws.
- **Signal Forms `validateAsync` Integration**:
  - `HistoryInsightsChatComponent` performs both the `< 3` trimmed-character `minLength` check and `QueryGuardrailService.evaluateQuery(...)` inside `validateAsync` on the debounced `query` field.
  - Maps `'toxic'`, `'off_topic'`, and `'minLength'` to distinct validation error kinds/messages rendered in `.chat-guardrail`.

## Testing Decisions

- **Guardrail Service Seam**: Mock `@mediapipe/tasks-decision` and `AiModelCacheService` to verify `prewarmChoice`, 3-way `evaluateChoice` probability selection, `resolveDelegate()` (`'GPU'` / `undefined` / `'CPU'`), `DestroyRef` cleanup, and fallback to `ai-safety.utils.ts`.
- **Chat Component Seam**: Verify `< 3` char `minLength` handling inside `validateAsync` without calling `DecisionMaker`, async `'toxic'` / `'off_topic'` / `'relevant'` states, submit disablement while `pending()` or invalid, and tailored `.chat-guardrail` messages.

## Out of Scope

- Multi-model caching and downloader UI (covered in `.scratch/multi-model-cache/`).
- Deleting `ai-safety.utils.ts` (retained intentionally as fallback).
