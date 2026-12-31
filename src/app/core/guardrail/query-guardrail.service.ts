import type { AiModelId } from '@/core/ai';
import { AI_MODEL_IDS, AI_MODEL_URLS, resolveDelegate, resolveWasmPath } from '@/core/ai';
import { AiModelCacheService } from '@/core/ai/ai-model-cache.service';
import { ManagedModelSession } from '@/core/ai/managed-model-session';
import { WINDOW } from '@/core/tokens/window.const';
import { inject, Service, signal } from '@angular/core';
import type { ChoiceQuestion, DecisionMaker } from '@mediapipe/tasks-decision';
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
  readonly #cacheService = inject(AiModelCacheService);
  readonly #lastResult = signal<QueryGuardrailResult | null>(null);
  readonly #session = new ManagedModelSession<DecisionMaker>((id) => this.initializeDecisionMaker(id));

  readonly lastResult = this.#lastResult.asReadonly();

  private async initializeDecisionMaker(id: AiModelId): Promise<DecisionMaker | null> {
    const delegate = resolveDelegate(AI_MODEL_URLS[id], this.#window);
    if (!delegate) {
      return null;
    }

    const modelAssetPath = await this.#cacheService.getModelUrl(id);
    if (!modelAssetPath) {
      return null;
    }

    const { DecisionMaker, FilesetResolver } = await import('@mediapipe/tasks-decision');
    const wasmFileset = await FilesetResolver.forDecisionTasks(resolveWasmPath(WASM_DIR, this.#window));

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

  /**
   * Evaluates a user query into a 3-way guardrail result using MediaPipe DecisionMaker,
   * falling back to the deterministic keyword/stemmer check when unavailable.
   */
  async evaluateQuery(query: string): Promise<QueryGuardrailResult> {
    const result = await this.resolveEvaluation(query);
    this.#lastResult.set(result);
    return result;
  }

  private evaluateWithFallback(query: string): QueryGuardrailResult {
    return {
      verdict: isQuerySafeAndRelevant(query),
      source: 'fallback',
    };
  }

  private async resolveEvaluation(query: string): Promise<QueryGuardrailResult> {
    try {
      const evaluateWithDecisionMaker = async (decisionMaker: DecisionMaker): Promise<QueryGuardrailResult> => {
        const { probabilities } = await decisionMaker.evaluateChoice(query, GUARDRAIL_CHOICE_QUESTION);
        return {
          verdict: this.pickTopVerdict(probabilities),
          source: 'decision-maker',
        };
      };
      return await this.#session.withSession(
        AI_MODEL_IDS.GUARDRAIL,
        evaluateWithDecisionMaker,
        this.evaluateWithFallback(query),
      );
    } catch (error) {
      console.warn('[QueryGuardrailService] DecisionMaker evaluation failed, using fallback:', error);
      return this.evaluateWithFallback(query);
    }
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
}
