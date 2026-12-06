/**
 * Semantic classification verdict returned by the on-device query guardrail.
 */
export type QueryGuardrailVerdict = 'relevant' | 'off_topic' | 'toxic';

/**
 * Indicates whether the guardrail verdict was produced by MediaPipe DecisionMaker or the keyword/stemmer fallback.
 */
export type QueryGuardrailSource = 'decision-maker' | 'fallback';
