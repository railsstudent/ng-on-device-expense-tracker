import type { AiModelId } from '@/core/ai';
import { AI_MODEL_IDS, AI_MODEL_URLS, resolveDelegate, resolveWasmPath } from '@/core/ai';
import { AiModelCacheService } from '@/core/ai/ai-model-cache.service';
import { WINDOW } from '@/core/tokens/window.const';
import type { Expense } from '@/shared/interfaces/expense.interface';
import { HttpClient } from '@angular/common/http';
import { DestroyRef, inject, Service } from '@angular/core';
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
  #destroyRef = inject(DestroyRef);
  #cacheService = inject(AiModelCacheService);
  #httpService = inject(HttpClient);

  #universalEmbedderPromise: Promise<UniversalEmbedder | null> | null = null;
  #cachedModelPath: string | null = null;
  #activeEmbeddings = 0;
  #pendingClose = false;
  #embeddingCache = new Map<string, Embedding>();

  constructor() {
    this.#destroyRef.onDestroy(() => this.closeActiveEmbedder());
  }

  async findRelevantExpenses(query: string, expenses: Expense[]): Promise<Expense[]> {
    const trimmedQuery = query.trim();
    if (trimmedQuery === '' || expenses.length === 0) {
      return [];
    }
    try {
      const { UniversalEmbedder } = await import('@mediapipe/tasks-retrieval');
      const universalEmbedder = await this.getValidUniversalEmbedder(AI_MODEL_IDS.EXPENSE_EMBEDDER);
      if (!universalEmbedder) {
        return [];
      }
      this.#activeEmbeddings = this.#activeEmbeddings + 1;
      const queryEmbedding = (await universalEmbedder.embedText(trimmedQuery)).embeddings[0];
      return await this.evaluateExpenses(
        expenses,
        queryEmbedding,
        universalEmbedder,
        UniversalEmbedder.cosineSimilarity,
      );
    } catch (error) {
      console.error('Error finding relevant expenses:', error);
      return [];
    } finally {
      this.#activeEmbeddings = Math.max(0, this.#activeEmbeddings - 1);
      if (this.#activeEmbeddings === 0 && this.#pendingClose) {
        this.#pendingClose = false;
        await this.closeActiveEmbedder();
      }
    }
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
          // console.log('cosine similarity', windowText, similarity);
          relevantExpenses.push(expense);
          break;
        }
      }
    }
    return relevantExpenses;
  }

  private async getValidUniversalEmbedder(id: AiModelId): Promise<UniversalEmbedder | null> {
    const modelUrl = AI_MODEL_URLS[id];
    if (this.#universalEmbedderPromise && this.#cachedModelPath !== modelUrl) {
      await this.closeActiveEmbedder();
    }

    if (!this.#universalEmbedderPromise) {
      this.#cachedModelPath = modelUrl;
      this.#universalEmbedderPromise = this.initializeUniversalEmbedder(id)
        .then((universalEmbedder) => {
          if (!universalEmbedder) {
            this.resetUniversalEmbedderState();
          }
          return universalEmbedder;
        })
        .catch((error) => {
          this.resetUniversalEmbedderState();
          throw error;
        });
    }

    return this.#universalEmbedderPromise;
  }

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

  private async closeActiveEmbedder(): Promise<void> {
    if (this.#activeEmbeddings > 0) {
      this.#pendingClose = true;
      return;
    }

    if (!this.#universalEmbedderPromise) {
      return;
    }

    try {
      const universalEmbedder = await this.#universalEmbedderPromise;
      if (universalEmbedder) {
        universalEmbedder.close();
      }
    } catch {
      // Ignore initialization or WASM teardown errors during cleanup
    } finally {
      this.resetUniversalEmbedderState();
    }
  }

  private resetUniversalEmbedderState(): void {
    this.#universalEmbedderPromise = null;
    this.#cachedModelPath = null;
  }

  clearCache() {
    this.#embeddingCache.clear();
  }
}
