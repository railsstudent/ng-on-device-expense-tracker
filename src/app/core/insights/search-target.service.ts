import { parseSearchTargetResponse, safeDeleteConversation } from '@/core/insights/insight-response.utils';
import { injectAsync, Service } from '@angular/core';
import type { Conversation } from '@litert-lm/core';

const TARGET_EXTRACTION_PROMPT = (userQuery: string) =>
  `Extract the core spending target (merchant, item, or category) from this expense query.
Output ONLY raw JSON (no markdown or filler): {"target":"<phrase>"} or {"target":null} if the query is a broad aggregation with no specific target (e.g. "What are my highest costs this month?").

Examples:
- "Find Bus ride expenses and find the costs, high costs, low costs, and frequencies." -> {"target":"Bus ride"}
- "How much did I spend on coffee?" -> {"target":"coffee"}
- "What was my highest expense?" -> {"target":null}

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
  async extractSearchTarget(query: string): Promise<string | null> {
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
        return trimmed;
      }

      const response = await tempConversation.sendMessage(TARGET_EXTRACTION_PROMPT(trimmed));
      return parseSearchTargetResponse(response, trimmed);
    } catch (err) {
      console.warn('Error extracting search target, falling back to raw query:', err);
      return trimmed;
    } finally {
      await safeDeleteConversation(tempConversation);
    }
  }
}
