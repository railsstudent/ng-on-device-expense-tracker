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
      { content: '```json\n{"target":"Bus ride"}\n```' },
      'Find Bus ride expenses',
    );

    expect(target).toBe('Bus ride');
  });

  it('should treat literal "null" target strings as null in parseSearchTargetResponse', () => {
    expect(parseSearchTargetResponse({ content: '{"target":"null"}' }, 'fallback')).toBeNull();
    expect(parseSearchTargetResponse({ content: '{"target":" NULL "}' }, 'fallback')).toBeNull();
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
