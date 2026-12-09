import type { InsightsResponse } from '@/core/insights/insights-response.interface';
import type { Conversation } from '@litert-lm/core';
import { jsonrepair } from 'jsonrepair';

function isStreamChunk(chunk: unknown): chunk is { content: unknown } {
  return typeof chunk === 'object' && chunk !== null && 'content' in chunk;
}

/**
 * Extracts plain text from a LiteRT-LM string or multi-part content payload.
 */
export function extractChunkText(content: unknown): string {
  if (typeof content === 'string') {
    return content;
  }
  if (Array.isArray(content)) {
    return content
      .map((item) => {
        if (typeof item === 'string') {
          return item;
        }
        if (item && typeof item === 'object' && typeof (item as Record<string, unknown>)['text'] === 'string') {
          return (item as Record<string, unknown>)['text'] as string;
        }
        return '';
      })
      .join('');
  }
  return '';
}

/**
 * Extracts the raw text string from a single-turn LiteRT-LM sendMessage response.
 */
export function extractMessageText(response: unknown): string {
  if (typeof response === 'string') {
    return response;
  }
  if (isStreamChunk(response)) {
    return extractChunkText(response.content);
  }
  return '';
}

function extractJsonCandidate(rawText: string): string {
  const withoutFences = rawText.replace(/```(?:json)?\s*/gi, '').replace(/```/g, '');
  const jsonStart = withoutFences.indexOf('{');
  return jsonStart >= 0 ? withoutFences.slice(jsonStart).trim() : withoutFences.trim();
}

/**
 * Parses a Gemma 4 target-extraction JSON response, returning null for broad queries
 * or falling back to fallbackQuery when the response is malformed.
 */
export function parseSearchTargetResponse(response: unknown, fallbackQuery: string): string | null {
  const rawText = extractMessageText(response);
  const parsed = JSON.parse(jsonrepair(extractJsonCandidate(rawText))) as { target?: unknown } | null;
  if (!parsed || typeof parsed !== 'object') {
    return fallbackQuery;
  }
  if (typeof parsed.target === 'string') {
    const target = parsed.target.trim();
    return target.length > 0 ? target : null;
  }
  return parsed.target === null ? null : fallbackQuery;
}

/**
 * Streams LiteRT-LM response chunks and repairs partial JSON on-the-fly.
 */
export async function* processInsightsStream(stream: AsyncIterable<unknown>): AsyncGenerator<InsightsResponse> {
  let lastValidResponse: InsightsResponse = { insights: [] };
  let buffer = '';

  for await (const chunk of stream) {
    if (isStreamChunk(chunk)) {
      buffer = buffer + extractChunkText(chunk.content);
      const candidate = extractJsonCandidate(buffer);
      if (candidate.startsWith('{')) {
        try {
          const repairedJson = jsonrepair(candidate);
          const parsed = JSON.parse(repairedJson);
          if (parsed && Array.isArray(parsed.insights)) {
            lastValidResponse = parsed as InsightsResponse;
          }
        } catch {
          // Keep yielding last valid parsed state upon json exception
        }
      }
      yield lastValidResponse;
    }
  }

  if (buffer.trim().length > 0 && lastValidResponse.insights.length === 0) {
    console.warn('Gemma 4 stream completed with no parsed insights. Raw output:', buffer);
  }
}

/**
 * Safely deletes a LiteRT-LM conversation session without throwing on cleanup errors.
 */
export async function safeDeleteConversation(conversation: Conversation | null | undefined): Promise<void> {
  if (conversation) {
    try {
      await conversation.delete();
    } catch (err) {
      console.warn('Error releasing LiteRT-LM conversation session memory:', err);
    }
  }
}
