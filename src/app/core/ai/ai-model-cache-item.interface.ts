import type { AiModelId } from '@/core/ai/ai-model.const';
import type { CacheState } from '@/core/ai/cache-state.interface';

export interface AiModelCacheItem {
  id: AiModelId;
  state: CacheState;
}
