import type { CacheStatus } from './cache-status.type';

export interface CacheState {
  status: CacheStatus;
  progress: number;
}
