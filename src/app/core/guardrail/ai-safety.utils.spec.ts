import { describe, it, expect } from 'vitest';
import { isQuerySafeAndRelevant } from './ai-safety.utils';

describe('isQuerySafeAndRelevant', () => {
  it("should return 'off_topic' for empty or very short queries", () => {
    expect(isQuerySafeAndRelevant('')).toBe('off_topic');
    expect(isQuerySafeAndRelevant('a')).toBe('off_topic');
    expect(isQuerySafeAndRelevant('hi')).toBe('off_topic');
  });

  it("should return 'toxic' for queries containing toxic words", () => {
    expect(isQuerySafeAndRelevant('how to kill my budget')).toBe('toxic');
    expect(isQuerySafeAndRelevant('hate this stupid expense')).toBe('toxic');
  });

  it("should return 'relevant' for safe queries with financial keywords", () => {
    expect(isQuerySafeAndRelevant('show my dining expenses')).toBe('relevant');
    expect(isQuerySafeAndRelevant('what is my total spending')).toBe('relevant');
    expect(isQuerySafeAndRelevant('analyze my ledger budget')).toBe('relevant');
  });

  it("should return 'off_topic' for completely safe but unrelated queries", () => {
    expect(isQuerySafeAndRelevant('where is Tokyo')).toBe('off_topic');
    expect(isQuerySafeAndRelevant('who won the world cup')).toBe('off_topic');
  });

  it('should be case-insensitive and handle leading/trailing whitespaces', () => {
    expect(isQuerySafeAndRelevant('  EXPENSE  ')).toBe('relevant');
    expect(isQuerySafeAndRelevant('sPeNdInG')).toBe('relevant');
    expect(isQuerySafeAndRelevant('  KiLl  ')).toBe('toxic');
    expect(isQuerySafeAndRelevant('HATE')).toBe('toxic');
  });

  it('should handle multi-line, tabs, and newline whitespace', () => {
    expect(isQuerySafeAndRelevant('my total\nbudget')).toBe('relevant');
    expect(isQuerySafeAndRelevant('category\tinsights')).toBe('relevant');
    expect(isQuerySafeAndRelevant('  \n  show\nexpenses  \n  ')).toBe('relevant');
    expect(isQuerySafeAndRelevant('dumb\ninsight')).toBe('toxic');
  });

  it('should support stemmed keyword variations and irregular forms', () => {
    // Regular inflections
    expect(isQuerySafeAndRelevant('Do I spend too much on traveling?')).toBe('relevant');
    expect(isQuerySafeAndRelevant('Am I shopping too much?')).toBe('relevant');
    expect(isQuerySafeAndRelevant('Show my shopping categories.')).toBe('relevant');

    // Irregular lemmas
    expect(isQuerySafeAndRelevant('Who spent the most last month?')).toBe('relevant');
    expect(isQuerySafeAndRelevant('What did I buy yesterday?')).toBe('relevant');
    expect(isQuerySafeAndRelevant('What was bought on amazon?')).toBe('relevant');
    expect(isQuerySafeAndRelevant('My flight to New York.')).toBe('relevant');
  });
});
