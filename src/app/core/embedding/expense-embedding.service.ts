import type { AiModelId } from '@/core/ai';
import { AI_MODEL_IDS, AI_MODEL_URLS, resolveDelegate, resolveWasmPath } from '@/core/ai';
import { AiModelCacheService } from '@/core/ai/ai-model-cache.service';
import { ManagedModelSession } from '@/core/ai/managed-model-session';
import { WINDOW } from '@/core/tokens/window.const';
import type { Expense } from '@/shared/interfaces/expense.interface';
import { HttpClient } from '@angular/common/http';
import { inject, Service } from '@angular/core';
import type { Embedding, UniversalEmbedder } from '@mediapipe/tasks-retrieval';
import { firstValueFrom } from 'rxjs';

const WASM_DIR = 'wasm-retrieval';
const DEFAULT_THRESHOLD = 0.78;

function buildTextWindows(text: string): string[] {
  const windowSize = 3;
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) {
    return [];
  }
  if (words.length <= windowSize) {
    return [words.join(' ')];
  }
  const windows: string[] = [];
  for (let i = 0; i <= words.length - windowSize; i = i + 1) {
    windows.push(words.slice(i, i + windowSize).join(' '));
  }
  return windows;
}

@Service()
export class ExpenseEmbeddingService {
  #window = inject(WINDOW);
  #cacheService = inject(AiModelCacheService);
  #httpService = inject(HttpClient);

  #embeddingCache = new Map<string, Embedding>();
  #session = new ManagedModelSession<UniversalEmbedder>((id) => this.initializeUniversalEmbedder(id));

  private async initializeUniversalEmbedder(id: AiModelId): Promise<UniversalEmbedder | null> {
    const delegate = resolveDelegate(AI_MODEL_URLS[id], this.#window);
    if (!delegate) {
      return null;
    }

    const modelAssetPath = await this.#cacheService.getModelUrl(id);
    if (!modelAssetPath) {
      return null;
    }

    const arrayBuffer = await firstValueFrom(this.#httpService.get(modelAssetPath, { responseType: 'arraybuffer' }));
    const modelAssetBuffer = new Uint8Array(arrayBuffer);

    const { FilesetResolver, UniversalEmbedder } = await import('@mediapipe/tasks-retrieval');
    const wasmFileset = await FilesetResolver.forRetrievalTasks(resolveWasmPath(WASM_DIR, this.#window));

    return UniversalEmbedder.createFromOptions(wasmFileset, {
      baseOptions: {
        modelAssetBuffer,
        delegate,
      },
    });
  }

  async findRelevantExpenses(queries: string[], expenses: Expense[]): Promise<Expense[]> {
    const uniqueTargets = this.deduplicateSearchTargets(queries);
    if (uniqueTargets.length === 0 || expenses.length === 0) {
      return [];
    }

    try {
      const findWithEmbedder = async (universalEmbedder: UniversalEmbedder): Promise<Expense[]> => {
        const { UniversalEmbedder } = await import('@mediapipe/tasks-retrieval');
        const seenExpenseIds = new Set<number>();
        const relevantExpenses: Expense[] = [];

        const queryEmbeddingPromises = uniqueTargets.map(async (q) => {
          const embeddingResults = await universalEmbedder.embedText(q);
          return embeddingResults.embeddings[0];
        });
        const queryEmbeddings = await Promise.all(queryEmbeddingPromises);

        for (const queryEmbedding of queryEmbeddings) {
          const currentQueryExpenses = await this.evaluateExpenses(
            expenses,
            queryEmbedding,
            universalEmbedder,
            UniversalEmbedder.cosineSimilarity,
          );
          for (const expense of currentQueryExpenses) {
            if (expense.id && !seenExpenseIds.has(expense.id)) {
              seenExpenseIds.add(expense.id);
              relevantExpenses.push(expense);
            }
          }
        }
        return [...relevantExpenses].sort((a, b) => (a.id && b.id ? a.id - b.id : 0));
      };

      return await this.#session.withSession(AI_MODEL_IDS.EXPENSE_EMBEDDER, findWithEmbedder, []);
    } catch (error) {
      console.error('Error finding relevant expenses:', error);
      return [];
    }
  }

  private deduplicateSearchTargets(searchTargets: string[]) {
    const uniqueMap = new Map<string, string>();
    for (const target of searchTargets) {
      const trimmed = target.trim();
      const key = trimmed.toLowerCase();
      if (trimmed.length > 0 && !uniqueMap.has(key)) {
        uniqueMap.set(key, trimmed);
      }
    }
    const trimmedQueries = [...uniqueMap.values()];
    return trimmedQueries;
  }

  private async evaluateExpenses(
    expenses: Expense[],
    queryEmbedding: Embedding,
    universalEmbedder: UniversalEmbedder,
    cosineSimilarity: (u: Embedding, v: Embedding) => number,
  ): Promise<Expense[]> {
    const relevantExpenses: Expense[] = [];
    for (const expense of expenses) {
      const windows = buildTextWindows(expense.merchantName);
      for (const windowText of windows) {
        const expenseEmbedding =
          this.#embeddingCache.get(windowText) ?? (await universalEmbedder.embedText(windowText)).embeddings[0];
        this.#embeddingCache.set(windowText, expenseEmbedding);
        const similarity = cosineSimilarity(queryEmbedding, expenseEmbedding);
        console.log('cosine similarity', windowText, similarity);
        if (similarity >= DEFAULT_THRESHOLD) {
          relevantExpenses.push(expense);
          break;
        }
      }
    }
    return relevantExpenses;
  }
}
