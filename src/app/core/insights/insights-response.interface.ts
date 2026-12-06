export interface Insight {
  type: 'anomaly' | 'saving' | 'trend' | 'general';
  title: string;
  message: string;
}

/**
 * Represents the full structured JSON container payload returned by the Gemma 4 streaming model.
 */
export interface InsightsResponse {
  insights: Insight[];
}
