import type { AiSessionState } from '@/core/insights/ai-session-state.interface';
import { computeExpenseStatsJson } from '@/core/insights/insight-calculator.utils';
import { processInsightsStream, safeDeleteConversation } from '@/core/insights/insight-response.utils';
import type { InsightsResponse } from '@/core/insights/insights-response.interface';
import type { Expense } from '@/shared/interfaces/expense.interface';
import { computed, DestroyRef, inject, injectAsync, Service, signal } from '@angular/core';
import type { Conversation } from '@litert-lm/core';

const INSIGHTS_SYSTEM_PROMPT = `You are "Gemma 4", an on-device financial assistant. Analyze the CSV raw expenses and "precomputedSummary" JSON.

Output ONLY raw JSON conforming to this schema (no conversational filler or \`\`\`json wrapping):
{"insights":[{"type":"anomaly"|"saving"|"trend"|"general","title":"Title","message":"Analysis details."}]}

RULES:
1. MATH GUARDRAIL: Defer all sums, averages, and statistics to the "precomputedSummary" JSON (including daily category values in "temporal.dailyTrends"). NEVER calculate sums or trends from raw CSV lines yourself.
2. Search raw CSV lines (Date|Category|Merchant|Amount) only for specific text lookups. If calculations are too complex, list records and state you cannot guarantee the sum.
3. Keep insights accurate, concise, and focused. Emit a separate item in "insights" for each distinct metric, record, or sub-question asked (e.g., separate cards for highest, lowest, and average). Return {"insights":[]} if none match.`;

/**
 * Generates the full priming prompt with system instructions, precomputed math JSON, and compact labeled expense context.
 * Follows arrow function implicit-return shortcut for single-line returns.
 */
const INSIGHTS_PRIMING_PROMPT = (datasetCsv: string, precomputedSummaryJson: string) =>
  `${INSIGHTS_SYSTEM_PROMPT}\n\nHere is the 100% accurate "precomputedSummary" JSON object representing the dataset's aggregate metrics:\n${precomputedSummaryJson}\n\nAnd here is the detailed raw expense dataset:\n${datasetCsv}`;

/**
 * Generates the user prompt dynamically from the input query.
 * Follows arrow function implicit-return shortcut for single-line returns.
 */
const INSIGHTS_USER_PROMPT = (userQuery: string) =>
  `Query: "${userQuery}"\n\nOutput ONLY raw JSON (no markdown fences) matching the exact JSON format specified in system instructions.`;

@Service()
export class InsightService {
  readonly #getEngineService = injectAsync(() =>
    import('@/core/ai/gemma-engine.service').then((m) => m.GemmaEngineService),
  );

  readonly #state = signal<AiSessionState>({ status: 'idle' });
  #conversation: Conversation | null = null;
  #isPriming = false;

  #destroyRef = inject(DestroyRef);

  readonly status = computed(() => this.#state().status);
  readonly error = computed(() => this.#state().error);

  constructor() {
    this.#destroyRef.onDestroy(() => {
      safeDeleteConversation(this.#conversation)
        .finally(() => {
          this.#conversation = null;
          this.#state.set({ status: 'idle' });
        })
        .catch(() => undefined);
    });
  }

  /**
   * Helper to format raw expenses into a compact pipe-delimited CSV structure.
   * Restores highly optimized format to save 61% of transaction record token load.
   */
  private formatExpensesToCsv(expenses: Expense[]): string {
    return [
      'Date|Category|Merchant|Amount',
      ...expenses.map(
        (e) =>
          `${e.transactionDate}|${e.category.replace(/\|/g, ' ')}|${e.merchantName.replace(/\|/g, ' ')}|${e.amount.toFixed(2)}`,
      ),
    ].join('\n');
  }

  /**
   * Safe and lazy priming helper.
   * Initializes the engine and sets up the conversation with the designated dataset.
   */
  private async primeContext(expenses: Expense[]): Promise<void> {
    if (this.#isPriming) {
      return;
    }
    this.#isPriming = true;
    this.#state.set({ status: 'priming' });

    try {
      const engineService = await this.#getEngineService();
      const engine = await engineService.getEngine();

      await safeDeleteConversation(this.#conversation);
      this.#conversation = null;

      const conversationInstance = await engine.createConversation();
      if (!conversationInstance) {
        throw new Error('Failed to create a local Gemma 4 conversation session.');
      }
      this.#conversation = conversationInstance;

      const datasetCsv = this.formatExpensesToCsv(expenses);
      const precomputedStatsJson = computeExpenseStatsJson(expenses);
      const primingPrompt = INSIGHTS_PRIMING_PROMPT(datasetCsv, precomputedStatsJson);

      await this.#conversation.sendMessage(primingPrompt);

      this.#state.set({ status: 'ready' });
    } catch (err) {
      console.error('Error priming Gemma 4 context:', err);
      const msg = err instanceof Error ? err.message : 'Failed to prime AI context.';
      this.#state.set({ status: 'failed', error: msg });
      throw err;
    } finally {
      this.#isPriming = false;
    }
  }

  /**
   * Releases the active insights conversation so another service can safely use the shared Engine.
   */
  async releaseConversation(): Promise<void> {
    await safeDeleteConversation(this.#conversation);
    this.#conversation = null;
  }

  /**
   * Core generator function to stream insights on-demand.
   * Always primes a fresh conversation with the current dataset before executing the query.
   */
  async *streamInsights(userQuery: string, expenses: Expense[]): AsyncGenerator<InsightsResponse> {
    await this.primeContext(expenses);

    if (!this.#conversation) {
      throw new Error('AI conversation session is not initialized.');
    }

    this.#state.set({ status: 'thinking' });

    try {
      const userPrompt = INSIGHTS_USER_PROMPT(userQuery);
      const stream = await this.#conversation.sendMessageStreaming(userPrompt);

      yield* processInsightsStream(stream);
      this.#state.set({ status: 'ready' });
    } catch (err) {
      console.error('Error streaming insights:', err);
      this.#conversation = null;
      const msg = err instanceof Error ? err.message : 'Error generating insights.';
      this.#state.set({ status: 'failed', error: msg });
      throw err;
    }
  }
}
