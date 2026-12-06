# 04: Fetch model URL only during DecisionMaker initialization

**What to build:** `QueryGuardrailService` should only resolve the model asset URL via `getModelUrl(id)` when initializing a new `DecisionMaker` (after confirming a valid compute delegate exists), rather than on every query evaluation. Repeated queries against an already-initialized `DecisionMaker` reuse the cached instance without reading CacheStorage or minting a new `blob:` URL per query, while still falling back to deterministic safety rules when the model is not cached yet or initialization fails. Also remove the leftover `console.log` for `modelAssetPath`.

**Blocked by:** None (can start immediately)

**Status:** done

## Proposed Implementation

```ts
  private async resolveEvaluation(query: string, id = AI_MODEL_IDS.EMBEDDING_GEMMA_2): Promise<QueryGuardrailResult> {
    try {
      const decisionMaker = await this.getValidDecisionMaker(id);
      if (!decisionMaker) {
        return this.evaluateWithFallback(query);
      }

      const { probabilities } = await decisionMaker.evaluateChoice(query, GUARDRAIL_CHOICE_QUESTION);
      return {
        verdict: this.pickTopVerdict(probabilities),
        source: 'decision-maker',
      };
    } catch (error) {
      console.warn('[QueryGuardrailService] DecisionMaker evaluation failed, using fallback:', error);
      return this.evaluateWithFallback(query);
    }
  }

  private async getValidDecisionMaker(id: AiModelId = AI_MODEL_IDS.EMBEDDING_GEMMA_2): Promise<DecisionMaker | null> {
    const modelUrl = AI_MODEL_URLS[id];
    if (this.#decisionMakerPromise && this.#cachedModelPath !== modelUrl) {
      await this.closeActiveDecisionMaker();
    }

    if (!this.#decisionMakerPromise) {
      this.#cachedModelPath = modelUrl;
      this.#decisionMakerPromise = this.initializeDecisionMaker(id)
        .then((decisionMaker) => {
          if (!decisionMaker) {
            this.resetDecisionMakerState();
          }
          return decisionMaker;
        })
        .catch((error) => {
          this.resetDecisionMakerState();
          throw error;
        });
    }

    return this.#decisionMakerPromise;
  }

  private async initializeDecisionMaker(id: AiModelId): Promise<DecisionMaker | null> {
    const delegate = this.resolveDelegate(AI_MODEL_URLS[id]);
    if (!delegate) {
      return null;
    }

    const modelAssetPath = await this.#cacheService.getModelUrl(id);
    if (!modelAssetPath) {
      return null;
    }

    const { DecisionMaker, FilesetResolver } = await import('@mediapipe/tasks-decision');
    const wasmFileset = await FilesetResolver.forDecisionTasks(WASM_PATH);

    const decisionMaker = await DecisionMaker.createFromOptions(wasmFileset, {
      baseOptions: {
        modelAssetPath,
        delegate,
      },
      backendType: DECISION_BACKEND_TYPE,
      maxNumTokens: MAX_NUM_TOKENS,
    });

    await decisionMaker.prewarmChoice(GUARDRAIL_CHOICE_QUESTION);

    return decisionMaker;
  }
```

### Unit Test Update

```ts
it('should reuse DecisionMaker and only call getModelUrl once across queries', async () => {
  mockCacheService.getModelUrl.mockResolvedValue('blob:http://localhost/uuid-1');
  const service = createService();

  await service.evaluateQuery('how much did I spend on dining?');
  await service.evaluateQuery('what is my highest spending category?');

  expect(mockCacheService.getModelUrl).toHaveBeenCalledTimes(1);
  expect(DecisionMaker.createFromOptions).toHaveBeenCalledTimes(1);
  expect(mockDecisionMaker.close).not.toHaveBeenCalled();
});
```

## Acceptance Criteria

- [x] `resolveEvaluation` delegates directly to `getValidDecisionMaker(id)` without calling `getModelUrl(id)` or logging `modelAssetPath`.
- [x] `getValidDecisionMaker(id)` accepts only the model ID (defaulting to `embedding-gemma-2`) and calls `initializeDecisionMaker(id)` only when no active `DecisionMaker` promise exists for `AI_MODEL_URLS[id]`.
- [x] `initializeDecisionMaker(id)` resolves the delegate first and only then calls `getModelUrl(id)`, returning `null` (and resetting cached state) if either the delegate or model URL is unavailable.
- [x] Unit tests verify `getModelUrl` is called only once across multiple `evaluateQuery` calls for the same model, and fallback tests continue to pass when `getModelUrl` returns `null`.
- [x] Targeted unit tests and ESLint pass with zero errors.
