/**
 * Name of the Cache Storage bucket where sharded model weights are saved.
 */
export const AI_CACHE_NAME = 'JMWebAIModels';
export const HUNDRED = 100;

export const AI_MODEL_IDS = {
  GEMMA_4: 'gemma-4',
  EMBEDDING_GEMMA_2: 'embedding-gemma-2',
  EXPENSE_EMBEDDER: 'expense-embedder',
} as const;

export type AiModelId = (typeof AI_MODEL_IDS)[keyof typeof AI_MODEL_IDS];

export const AI_MODEL_URLS: Record<AiModelId, string> = {
  [AI_MODEL_IDS.GEMMA_4]:
    'https://huggingface.co/litert-community/gemma-4-E2B-it-litert-lm/resolve/main/gemma-4-E2B-it-web.litertlm',
  [AI_MODEL_IDS.EMBEDDING_GEMMA_2]:
    'https://huggingface.co/litert-community/embeddinggemma-2-text-270m-litert-lm/resolve/main/embeddinggemma-2-text-270m.litertlm',
  [AI_MODEL_IDS.EXPENSE_EMBEDDER]:
    'https://huggingface.co/litert-community/embeddinggemma-2-text-270m-litert-lm/resolve/main/embeddinggemma-2-text-270m.litertlm',
};
