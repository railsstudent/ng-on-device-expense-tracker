import type { QueryGuardrailSource, QueryGuardrailVerdict } from './query-guardrail-verdict.type';

/**
 * Combined guardrail classification result with its verdict and execution source.
 */
export interface QueryGuardrailResult {
  verdict: QueryGuardrailVerdict;
  source: QueryGuardrailSource;
}
