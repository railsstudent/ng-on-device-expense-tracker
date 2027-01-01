import { parseSearchTargetResponse, processInsightsStream } from '@/core/insights/insight-response.utils';
import { describe, expect, it } from 'vitest';

describe('insight-response.utils', () => {
  it('should parse insights from markdown-fenced or prose-prefixed streams', async () => {
    async function* mockStream() {
      await Promise.resolve();
      yield { content: 'Here is the analysis:\n```json\n{"insights":[{"type":"trend",' };
      yield { content: [{ type: 'thought' }, { text: '"title":"Bus Rides","message":"4 rides found."}]}```' }] };
    }

    const emitted = [];
    for await (const item of processInsightsStream(mockStream())) {
      emitted.push(item);
    }

    const last = emitted[emitted.length - 1];
    expect(last?.insights).toEqual([{ type: 'trend', title: 'Bus Rides', message: '4 rides found.' }]);
  });

  it('should parse target from markdown-fenced JSON in parseSearchTargetResponse', () => {
    const target = parseSearchTargetResponse(
      { content: '```json\n{"targets":["Bus ride"]}\n```' },
      'Find Bus ride expenses',
    );

    expect(target).toEqual(['Bus ride']);
  });

  it('should parse targets array from JSON in parseSearchTargetResponse', () => {
    expect(parseSearchTargetResponse({ content: '{"targets":["coffee","bus"]}' }, 'coffee and bus')).toEqual([
      'coffee',
      'bus',
    ]);
  });

  it('should trim, drop empty/null entries, and deduplicate targets case-insensitively', () => {
    expect(
      parseSearchTargetResponse({ content: '{"targets":[" coffee ", "Coffee", "", "null", " NULL ", "bus"]}' }, 'fb'),
    ).toEqual(['coffee', 'bus']);
  });

  it('should return null for null or empty targets arrays in parseSearchTargetResponse', () => {
    expect(parseSearchTargetResponse({ content: '{"targets":null}' }, 'fallback')).toBeNull();
    expect(parseSearchTargetResponse({ content: '{"targets":[]}' }, 'fallback')).toBeNull();
    expect(parseSearchTargetResponse({ content: '{"targets":["  ","null"]}' }, 'fallback')).toBeNull();
  });

  it('should treat literal "null" target strings as null in parseSearchTargetResponse', () => {
    expect(parseSearchTargetResponse({ content: '{"targets":"null"}' }, 'fallback')).toBeNull();
    expect(parseSearchTargetResponse({ content: '{"targets":" NULL "}' }, 'fallback')).toBeNull();
  });

  it('should fall back to [fallbackQuery] on malformed JSON in parseSearchTargetResponse', () => {
    expect(parseSearchTargetResponse({ content: 'not valid json at all' }, 'Find Bus ride')).toEqual(['Find Bus ride']);
  });

  it('should strip markdown fences around insight JSON', async () => {
    async function* mockStream() {
      await Promise.resolve();
      yield {
        content:
          '```json\n{\n  "insights": [\n    {\n      "type": "trend",\n      "title": "Highest Expense",\n      "message": "$120.00 highest single expense."\n    }\n  ]\n}\n```',
      };
    }

    const emitted = [];
    for await (const item of processInsightsStream(mockStream())) {
      emitted.push(item);
    }

    const last = emitted[emitted.length - 1];
    expect(last?.insights).toEqual([
      { type: 'trend', title: 'Highest Expense', message: '$120.00 highest single expense.' },
    ]);
  });
});

it('should preserve previously parsed insights when Gemma appends a trailing duplicate "insights":[]', async () => {
  async function* mockStream() {
    await Promise.resolve();
    yield {
      content: '{"insights":[{"type":"general","title":"Travel","message":"Total $400.00."}]',
    };
    yield {
      content: ',"insights":[]}',
    };
  }

  const emitted = [];
  for await (const item of processInsightsStream(mockStream())) {
    emitted.push(item);
  }

  const last = emitted[emitted.length - 1];
  expect(last?.insights).toEqual([{ type: 'general', title: 'Travel', message: 'Total $400.00.' }]);
});
