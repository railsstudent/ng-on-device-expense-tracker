import type { AiModelId } from '@/core/consts/ai-model.const';
import type { CacheState } from '@/core/services/ai/cache-state.interface';

export interface AiModelCacheItem {
  id: AiModelId;
  state: CacheState;
}
