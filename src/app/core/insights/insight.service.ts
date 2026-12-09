import type { AiSessionState } from '@/core/insights/ai-session-state.interface';
import { computeExpenseStatsJson } from '@/core/insights/insight-calculator.utils';
import type { InsightsResponse } from '@/core/insights/insights-response.interface';
import type { Expense } from '@/shared/interfaces/expense.interface';
import { computed, DestroyRef, inject, injectAsync, onIdle, Service, signal } from '@angular/core';
import type { Conversation } from '@litert-lm/core';
import { jsonrepair } from 'jsonrepair';

function isStreamChunk(chunk: unknown): chunk is { content: unknown } {
  return typeof chunk === 'object' && chunk !== null && 'content' in chunk;
}

const INSIGHTS_SYSTEM_PROMPT = `You are "Gemma 4", an on-device financial assistant. Analyze the CSV raw expenses and "precomputedSummary" JSON.

Output ONLY raw JSON conforming to this schema (no conversational filler or \`\`\`json wrapping):
{"insights":[{"type":"anomaly"|"saving"|"trend"|"general","title":"Title","message":"Analysis details."}]}

RULES:
1. MATH GUARDRAIL: Defer all sums, averages, and statistics to the "precomputedSummary" JSON (including daily category values in "temporal.dailyTrends"). NEVER calculate sums or trends from raw CSV lines yourself.
2. Search raw CSV lines (Date|Category|Merchant|Amount) only for specific text lookups. If calculations are too complex, list records and state you cannot guarantee the sum.
3. Keep insights accurate, concise, and focused. Return {"insights":[]} if none match.`;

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
  `Query: "${userQuery}"\n\nGenerate insights matching this query in the exact JSON format specified in system instructions.`;

function areExpenseListsEqual(a: Expense[] | null, b: Expense[]): boolean {
  if (!a || a.length !== b.length) {
    return false;
  }

  const aIds = a.map((e) => e.id);
  const bIds = b.map((e) => e.id);
  if (aIds.some((id) => !id) || bIds.some((id) => !id)) {
    return false;
  }

  const sortedAIds = [...aIds].sort((x, y) => Number(x) - Number(y));
  const sortedBIds = [...bIds].sort((x, y) => Number(x) - Number(y));

  return sortedAIds.every((id, i) => id === sortedBIds[i]);
}

const MAX_CONVERSATION_TURNS = 5;

@Service()
export class InsightService {
  readonly #getEngineService = injectAsync(
    () => import('@/core/ai/gemma-engine.service').then((m) => m.GemmaEngineService),
    { prefetch: onIdle },
  );

  readonly #state = signal<AiSessionState>({ status: 'idle' });
  #conversation: Conversation | null = null;
  #isPriming = false;
  #lastPrimedExpenses: Expense[] | null = null;

  #destroyRef = inject(DestroyRef);

  // Sliding 2-Question Context State Properties
  #turnsCount = 0;
  #previousQueries: string[] = [];

  readonly status = computed(() => this.#state().status);
  readonly error = computed(() => this.#state().error);

  constructor() {
    this.#destroyRef.onDestroy(() => {
      this.safeDeleteConversation(this.#conversation).finally(() => {
        this.resetSession();
        this.#state.set({ status: 'idle' });
      });
    });
  }

  private async safeDeleteConversation(conversation: Conversation | null | undefined): Promise<void> {
    if (conversation) {
      try {
        await conversation.delete();
      } catch (err) {
        console.warn('Error releasing LiteRT-LM conversation session memory:', err);
      }
    }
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
  private async primeContext(expenses: Expense[], previousQueries?: string[]): Promise<void> {
    if (this.#isPriming) {
      return;
    }
    this.#isPriming = true;
    this.#state.set({ status: 'priming' });

    try {
      const engineService = await this.#getEngineService();
      const engine = await engineService.getEngine();

      await this.safeDeleteConversation(this.#conversation);
      this.#conversation = null;

      const conversationInstance = await engine.createConversation();
      if (!conversationInstance) {
        throw new Error('Failed to create a local Gemma 4 conversation session.');
      }
      this.#conversation = conversationInstance;

      const datasetCsv = this.formatExpensesToCsv(expenses);
      const precomputedStatsJson = computeExpenseStatsJson(expenses);
      let primingPrompt = INSIGHTS_PRIMING_PROMPT(datasetCsv, precomputedStatsJson);

      if (previousQueries && previousQueries.length > 0) {
        const formattedQueries = previousQueries.map((q) => `"${q}"`).join(', ');
        primingPrompt = `${primingPrompt}\n\nNote: In this session, the user previously asked about: ${formattedQueries}. Keep this in mind if their next query is a follow-up.`;
      }

      await this.#conversation.sendMessage(primingPrompt);

      this.#lastPrimedExpenses = expenses;
      this.#turnsCount = 0;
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
   * Private helper to extract plain text string from multi-part or string response chunks.
   */
  private extractChunkText(content: unknown): string {
    if (typeof content === 'string') {
      return content;
    }
    if (Array.isArray(content) && content[0]) {
      const part = content[0] as Record<string, unknown>;
      if (part && typeof part['text'] === 'string') {
        return part['text'];
      }
    }
    return '';
  }

  /**
   * Streams and repairs token chunks on-the-fly.
   */
  private async *processStream(stream: AsyncIterable<unknown>): AsyncGenerator<InsightsResponse> {
    let lastValidResponse: InsightsResponse = { insights: [] };
    let buffer = '';

    for await (const chunk of stream) {
      if (isStreamChunk(chunk)) {
        buffer = buffer + this.extractChunkText(chunk.content);
        try {
          const repairedJson = jsonrepair(buffer);
          const parsed = JSON.parse(repairedJson);
          if (parsed && Array.isArray(parsed.insights)) {
            lastValidResponse = parsed as InsightsResponse;
          }
        } catch {
          // Keep yielding last valid parsed state upon json exception
        }
        yield lastValidResponse;
      }
    }
  }

  private resetSession(): void {
    this.#conversation = null;
    this.#lastPrimedExpenses = null;
    this.#turnsCount = 0;
  }

  extractSearchTarget(query: string): Promise<string | null> {
    return Promise.resolve(null);
  }

  /**
   * Core generator function to stream insights on-demand.
   * Lazily checks if context needs to be primed before executing streaming queries.
   */
  async *streamInsights(userQuery: string, expenses: Expense[]): AsyncGenerator<InsightsResponse> {
    const isContextDifferent = !areExpenseListsEqual(this.#lastPrimedExpenses, expenses);
    const isContextExhausted = this.#turnsCount >= MAX_CONVERSATION_TURNS;

    if (!this.#conversation || isContextDifferent || isContextExhausted) {
      console.log(`Resetting/Priming AI Context. Different: ${isContextDifferent}, Exhausted: ${isContextExhausted}`);
      const previousQueries = isContextExhausted ? this.#previousQueries : undefined;
      await this.primeContext(expenses, previousQueries);
    }

    if (!this.#conversation) {
      throw new Error('AI conversation session is not initialized.');
    }

    this.#state.set({ status: 'thinking' });

    try {
      const userPrompt = INSIGHTS_USER_PROMPT(userQuery);
      const stream = await this.#conversation.sendMessageStreaming(userPrompt);

      this.#previousQueries.push(userQuery);
      if (this.#previousQueries.length > 2) {
        this.#previousQueries.shift();
      }
      this.#turnsCount = this.#turnsCount + 1;

      yield* this.processStream(stream);
      this.#state.set({ status: 'ready' });
    } catch (err) {
      console.error('Error streaming insights:', err);
      this.resetSession();
      const msg = err instanceof Error ? err.message : 'Error generating insights.';
      this.#state.set({ status: 'failed', error: msg });
      throw err;
    }
  }
}
