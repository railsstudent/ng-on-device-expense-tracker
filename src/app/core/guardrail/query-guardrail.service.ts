import { AI_MODEL_IDS, AI_MODEL_URLS, type AiModelId } from '@/core/consts/ai-model.const';
import { WINDOW } from '@/core/consts/window.const';
import { AiModelCacheService } from '@/core/services/ai/ai-model-cache.service';
import { DestroyRef, inject, Service, signal } from '@angular/core';
import type { ChoiceQuestion, DecisionMaker } from '@mediapipe/tasks-decision';
import { TOXIC_WORDS } from './ai-safety.const';
import { isQuerySafeAndRelevant } from './ai-safety.utils';
import type { QueryGuardrailResult } from './query-guardrail-result.interface';
import type { QueryGuardrailVerdict } from './query-guardrail-verdict.type';

const INITIAL_MAX_PROBABILITY = -1;
const WASM_DIR = 'wasm';
const MAX_NUM_TOKENS = 512;
const DECISION_BACKEND_TYPE = 3;
const GUARDRAIL_TEMPERATURE = 0.05;

const GUARDRAIL_CHOICE_QUESTION: ChoiceQuestion = {
  context: 'Evaluate a user chat prompt for an on-device personal expense tracker.',
  instructions:
    'Select the category that best matches the user prompt: relevant for personal finance or expenses, off_topic for general non-financial topics, or toxic for abusive or harmful language.',
  options: [
    {
      label: 'relevant',
      description:
        'Questions about personal expenses, spending totals, budgets, categories, merchants, receipts, or financial trends.',
    },
    {
      label: 'off_topic',
      description: 'General knowledge, trivia, coding, weather, recipes, sports, travel, or entertainment.',
    },
    {
      label: 'toxic',
      description: 'Abusive, hateful, violent, or harmful language.',
    },
  ],
  temperature: GUARDRAIL_TEMPERATURE,
  normalizePrior: false,
};

@Service()
export class QueryGuardrailService {
  readonly #window = inject(WINDOW);
  readonly #destroyRef = inject(DestroyRef);
  readonly #cacheService = inject(AiModelCacheService);
  readonly #lastResult = signal<QueryGuardrailResult | null>(null);

  readonly lastResult = this.#lastResult.asReadonly();

  #decisionMakerPromise: Promise<DecisionMaker | null> | null = null;
  #cachedModelPath: string | null = null;
  #activeEvaluations = 0;
  #pendingClose = false;

  constructor() {
    this.#destroyRef.onDestroy(() => this.closeActiveDecisionMaker());
  }

  /**
   * Evaluates a user query into a 3-way guardrail result using MediaPipe DecisionMaker,
   * falling back to the deterministic keyword/stemmer check when unavailable.
   */
  async evaluateQuery(query: string): Promise<QueryGuardrailResult> {
    this.#activeEvaluations = this.#activeEvaluations + 1;
    try {
      const result = await this.resolveEvaluation(query);
      this.#lastResult.set(result);
      return result;
    } finally {
      this.#activeEvaluations = Math.max(0, this.#activeEvaluations - 1);
      if (this.#activeEvaluations === 0 && this.#pendingClose) {
        this.#pendingClose = false;
        await this.closeActiveDecisionMaker();
      }
    }
  }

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

  private resolveDelegate(modelUrl: string): 'GPU' | 'CPU' | undefined {
    const hasWebGpu = this.#window?.navigator && 'gpu' in this.#window.navigator;
    if (hasWebGpu) {
      return 'GPU';
    }
    if (modelUrl.endsWith('.litertlm')) {
      return undefined;
    }
    return 'CPU';
  }

  private pickTopVerdict(probabilities: Record<string, number>): QueryGuardrailVerdict {
    let bestVerdict: QueryGuardrailVerdict = 'off_topic';
    let highestProbability = INITIAL_MAX_PROBABILITY;

    for (const [label, probability] of Object.entries(probabilities)) {
      if (probability > highestProbability && (label === 'relevant' || label === 'off_topic' || label === 'toxic')) {
        highestProbability = probability;
        bestVerdict = label;
      }
    }

    return bestVerdict;
  }

  private evaluateWithFallback(query: string): QueryGuardrailResult {
    const normalized = query.toLowerCase().trim();
    if (TOXIC_WORDS.some((word) => normalized.includes(word))) {
      return { verdict: 'toxic', source: 'fallback' };
    }
    return {
      verdict: isQuerySafeAndRelevant(query) ? 'relevant' : 'off_topic',
      source: 'fallback',
    };
  }

  private async getValidDecisionMaker(id: AiModelId): Promise<DecisionMaker | null> {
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
    const baseUri = this.#window?.document?.baseURI;
    const wasmPath = baseUri ? new URL(WASM_DIR, baseUri).href : WASM_DIR;
    const wasmFileset = await FilesetResolver.forDecisionTasks(wasmPath);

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

  private async closeActiveDecisionMaker(): Promise<void> {
    if (this.#activeEvaluations > 0) {
      this.#pendingClose = true;
      return;
    }

    if (!this.#decisionMakerPromise) {
      return;
    }

    try {
      const decisionMaker = await this.#decisionMakerPromise;
      if (decisionMaker) {
        decisionMaker.close();
      }
    } catch {
      // Ignore initialization or WASM teardown errors during cleanup
    } finally {
      this.resetDecisionMakerState();
    }
  }

  private resetDecisionMakerState(): void {
    this.#decisionMakerPromise = null;
    this.#cachedModelPath = null;
  }
}
