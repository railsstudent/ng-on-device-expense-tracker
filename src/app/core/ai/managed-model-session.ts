import { DestroyRef, inject } from '@angular/core';
import type { AiModelId } from './ai-model.const';
import { AI_MODEL_URLS } from './ai-model.const';

type CreateSessionFn<T> = (id: AiModelId) => Promise<T | null>;

export class ManagedModelSession<T extends { close(): void }> {
  #destroyRef = inject(DestroyRef);

  #sessionPromise: Promise<T | null> | null = null;
  #createSession: CreateSessionFn<T> | null = null;
  #cachedModelPath: string | null = null;
  #activeCount = 0;
  #pendingClose = false;

  constructor(createSessionCallback: CreateSessionFn<T>) {
    this.#createSession = createSessionCallback;
    this.#destroyRef.onDestroy(() => this.closeActiveSession());
  }

  private resetSessionState(): void {
    this.#sessionPromise = null;
    this.#cachedModelPath = null;
  }

  private async getValidSession(id: AiModelId): Promise<T | null> {
    const modelUrl = AI_MODEL_URLS[id];
    if (this.#sessionPromise && this.#cachedModelPath !== modelUrl) {
      await this.closeActiveSession();
    }

    if (!this.#createSession) {
      return null;
    }

    if (!this.#sessionPromise) {
      this.#cachedModelPath = modelUrl;
      this.#sessionPromise = this.#createSession(id)
        .then((decisionMaker) => {
          if (!decisionMaker) {
            this.resetSessionState();
          }
          return decisionMaker;
        })
        .catch((error) => {
          this.resetSessionState();
          throw error;
        });
    }

    return this.#sessionPromise;
  }

  private async closeActiveSession(): Promise<void> {
    if (this.#activeCount > 0) {
      this.#pendingClose = true;
      return;
    }

    if (!this.#sessionPromise) {
      return;
    }

    try {
      const decisionMaker = await this.#sessionPromise;
      if (decisionMaker) {
        decisionMaker.close();
      }
    } catch {
      // Ignore initialization or WASM teardown errors during cleanup
    } finally {
      this.resetSessionState();
    }
  }

  async withSession<R>(modelId: AiModelId, fn: (session: T) => Promise<R>, fallback: R): Promise<R> {
    try {
      const validSession = await this.getValidSession(modelId);
      if (!validSession) {
        return fallback;
      }

      this.#activeCount = this.#activeCount + 1;
      return await fn(validSession);
    } finally {
      this.#activeCount = Math.max(0, this.#activeCount - 1);
      if (this.#activeCount === 0 && this.#pendingClose) {
        this.#pendingClose = false;
        await this.closeActiveSession();
      }
    }
  }
}
