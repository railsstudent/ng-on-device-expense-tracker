import { parseSearchTargetResponse, safeDeleteConversation } from '@/core/insights/insight-response.utils';
import { injectAsync, Service } from '@angular/core';
import type { Conversation } from '@litert-lm/core';

const TARGET_EXTRACTION_PROMPT = (userQuery: string) =>
  `Extract ONLY the core spending target(s) (merchant, item, or category) from this expense query.
Exclude generic words (expenses, costs, spending, transactions, frequencies, totals, high, low) and time ranges (today, this month, last week).
Keep a single merchant, item, or compound noun phrase intact as ONE item. Only output multiple items when the query explicitly names separate, distinct targets joined by "and", "or", or ",".
Output ONLY raw JSON (no markdown or filler): {"targets":["<phrase>"]} or {"targets":null} if the query asks about overall spending, totals, or comparisons with no specific merchant, item, or category.

Examples:
- "Find Bus ride expenses and find the costs, high costs, low costs, and frequencies." -> {"targets":["Bus ride"]}
- "Show all airport expenses and calculate the total." -> {"targets":["airport"]}
- "How much did I spend on coffee last week?" -> {"targets":["coffee"]}
- "Starbucks coffee this month" -> {"targets":["Starbucks coffee"]}
- "How much did I spend on coffee and bus last month?" -> {"targets":["coffee","bus"]}
- "Compare groceries or dining this week" -> {"targets":["groceries","dining"]}
- "What was my highest expense?" -> {"targets":null}
- "Summarize my monthly spending." -> {"targets":null}

Query: "${userQuery}"`;

@Service()
export class SearchTargetService {
  readonly #getEngineService = injectAsync(() =>
    import('@/core/ai/gemma-engine.service').then((m) => m.GemmaEngineService),
  );

  /**
   * Extracts the core spending target from a compound query using an ephemeral Gemma 4 conversation.
   * Returns null for blank or broad aggregation queries, and falls back to the trimmed raw query on error.
   */
  async extractSearchTarget(query: string): Promise<string[] | null> {
    const trimmed = query.trim();
    if (!trimmed) {
      return null;
    }

    let tempConversation: Conversation | null = null;
    try {
      const engineService = await this.#getEngineService();
      const engine = await engineService.getEngine();
      tempConversation = await engine.createConversation();
      if (!tempConversation) {
        return [trimmed];
      }

      const response = await tempConversation.sendMessage(TARGET_EXTRACTION_PROMPT(trimmed));
      const searchTarget = parseSearchTargetResponse(response, trimmed);
      console.log('search target', query, searchTarget);
      return searchTarget;
    } catch (err) {
      console.warn('Error extracting search target, falling back to raw query:', err);
      return [trimmed];
    } finally {
      await safeDeleteConversation(tempConversation);
    }
  }
}
