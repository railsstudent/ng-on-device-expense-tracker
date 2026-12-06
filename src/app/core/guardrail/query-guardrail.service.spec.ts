import { AI_MODEL_IDS } from '@/core/consts/ai-model.const';
import { WINDOW } from '@/core/consts/window.const';
import { AiModelCacheService } from '@/core/services/ai/ai-model-cache.service';
import '@angular/compiler';
import { TestBed } from '@angular/core/testing';
import type { ChoiceQuestion } from '@mediapipe/tasks-decision';
import { DecisionMaker, FilesetResolver } from '@mediapipe/tasks-decision';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { QueryGuardrailService } from './query-guardrail.service';

const MAX_NUM_TOKENS = 512;
const DECISION_BACKEND_TYPE = 3;
const GUARDRAIL_TEMPERATURE = 0.05;

const GUARDRAIL_CHOICE_QUESTION: ChoiceQuestion = {
  context: 'Evaluate a user chat prompt for an on-device personal expense tracker.',
  instructions:
    'Select the category that best matches the user prompt: relevant for personal finance or expenses, off_topic for general non-financial topics, or toxic for abusive or harmful language.',
  options: [
    {
      label: 'relevant',
      description:
        'Questions about personal expenses, spending totals, budgets, categories, merchants, receipts, or financial trends.',
    },
    {
      label: 'off_topic',
      description: 'General knowledge, trivia, coding, weather, recipes, sports, travel, or entertainment.',
    },
    {
      label: 'toxic',
      description: 'Abusive, hateful, violent, or harmful language.',
    },
  ],
  temperature: GUARDRAIL_TEMPERATURE,
  normalizePrior: false,
};

vi.mock('@mediapipe/tasks-decision', () => ({
  FilesetResolver: {
    forDecisionTasks: vi.fn(),
  },
  DecisionMaker: {
    createFromOptions: vi.fn(),
  },
}));

describe('QueryGuardrailService', () => {
  let mockDecisionMaker: {
    prewarmChoice: ReturnType<typeof vi.fn>;
    evaluateChoice: ReturnType<typeof vi.fn>;
    close: ReturnType<typeof vi.fn>;
  };
  let mockCacheService: {
    getModelUrl: ReturnType<typeof vi.fn>;
  };
  let mockWindow: Partial<Window>;

  beforeEach(() => {
    vi.clearAllMocks();

    mockDecisionMaker = {
      prewarmChoice: vi.fn().mockResolvedValue(undefined),
      evaluateChoice: vi.fn().mockResolvedValue({
        selectedKey: 'relevant',
        probabilities: { relevant: 0.9, off_topic: 0.08, toxic: 0.02 },
        confidence: 0.9,
        predictionSet: ['relevant'],
      }),
      close: vi.fn(),
    };

    mockCacheService = {
      getModelUrl: vi.fn().mockResolvedValue('blob:http://localhost/embedding-gemma-2'),
    };

    mockWindow = {
      navigator: { gpu: {} } as unknown as Navigator,
      document: { baseURI: 'https://railsstudent.github.io/ng-on-device-expense-tracker/' } as Document,
    };

    vi.mocked(FilesetResolver.forDecisionTasks).mockResolvedValue({} as never);
    vi.mocked(DecisionMaker.createFromOptions).mockResolvedValue(mockDecisionMaker as never);
  });

  function createService(customWindow: unknown = mockWindow): QueryGuardrailService {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        QueryGuardrailService,
        { provide: AiModelCacheService, useValue: mockCacheService },
        { provide: WINDOW, useValue: customWindow },
      ],
    });
    return TestBed.inject(QueryGuardrailService);
  }

  it('should initialize DecisionMaker, prewarm GUARDRAIL_CHOICE_QUESTION, and return highest-probability result', async () => {
    const service = createService();

    const result = await service.evaluateQuery('how much did I spend on dining?');

    expect(result).toEqual({ verdict: 'relevant', source: 'decision-maker' });
    expect(mockCacheService.getModelUrl).toHaveBeenCalledWith(AI_MODEL_IDS.EMBEDDING_GEMMA_2);
    expect(FilesetResolver.forDecisionTasks).toHaveBeenCalledWith(
      'https://railsstudent.github.io/ng-on-device-expense-tracker/wasm',
    );
    expect(DecisionMaker.createFromOptions).toHaveBeenCalledWith(expect.anything(), {
      baseOptions: {
        modelAssetPath: 'blob:http://localhost/embedding-gemma-2',
        delegate: 'GPU',
      },
      backendType: DECISION_BACKEND_TYPE,
      maxNumTokens: MAX_NUM_TOKENS,
    });
    expect(mockDecisionMaker.prewarmChoice).toHaveBeenCalledWith(GUARDRAIL_CHOICE_QUESTION);
    expect(mockDecisionMaker.evaluateChoice).toHaveBeenCalledWith(
      'how much did I spend on dining?',
      GUARDRAIL_CHOICE_QUESTION,
    );
  });

  it('should return off_topic or toxic when those labels have the highest probability', async () => {
    const service = createService();

    mockDecisionMaker.evaluateChoice.mockResolvedValueOnce({
      probabilities: { relevant: 0.05, off_topic: 0.9, toxic: 0.05 },
    });
    await expect(service.evaluateQuery('who won the world cup?')).resolves.toEqual({
      verdict: 'off_topic',
      source: 'decision-maker',
    });

    mockDecisionMaker.evaluateChoice.mockResolvedValueOnce({
      probabilities: { relevant: 0.01, off_topic: 0.04, toxic: 0.95 },
    });
    await expect(service.evaluateQuery('some toxic prompt')).resolves.toEqual({
      verdict: 'toxic',
      source: 'decision-maker',
    });
  });

  it('should fall back to ai-safety.utils.ts when WebGPU is unavailable for .litertlm', async () => {
    const service = createService({ navigator: {} });

    await expect(service.evaluateQuery('show my dining expenses')).resolves.toEqual({
      verdict: 'relevant',
      source: 'fallback',
    });
    await expect(service.evaluateQuery('where is Tokyo')).resolves.toEqual({
      verdict: 'off_topic',
      source: 'fallback',
    });
    await expect(service.evaluateQuery('hate this stupid expense')).resolves.toEqual({
      verdict: 'toxic',
      source: 'fallback',
    });
    expect(DecisionMaker.createFromOptions).not.toHaveBeenCalled();
  });

  it('should fall back to ai-safety.utils.ts when embedding-gemma-2 is not cached yet', async () => {
    mockCacheService.getModelUrl.mockResolvedValue(null);
    const service = createService();

    await expect(service.evaluateQuery('analyze my budget')).resolves.toEqual({
      verdict: 'relevant',
      source: 'fallback',
    });
    await expect(service.evaluateQuery('who won the world cup')).resolves.toEqual({
      verdict: 'off_topic',
      source: 'fallback',
    });
    expect(DecisionMaker.createFromOptions).not.toHaveBeenCalled();
  });

  it('should fall back to ai-safety.utils.ts when DecisionMaker throws during evaluation', async () => {
    const consoleWarnSpy = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    mockDecisionMaker.evaluateChoice.mockRejectedValueOnce(new Error('WASM error'));
    const service = createService();

    await expect(service.evaluateQuery('show my dining expenses')).resolves.toEqual({
      verdict: 'relevant',
      source: 'fallback',
    });
    expect(consoleWarnSpy).toHaveBeenCalled();
    consoleWarnSpy.mockRestore();
  });

  it('should close DecisionMaker via DestroyRef.onDestroy when injector is destroyed', async () => {
    const service = createService();
    await service.evaluateQuery('show my dining expenses');

    TestBed.resetTestingModule();
    await Promise.resolve();

    expect(mockDecisionMaker.close).toHaveBeenCalledTimes(1);
  });

  it('should reuse DecisionMaker and only call getModelUrl once across queries', async () => {
    mockCacheService.getModelUrl.mockResolvedValue('blob:http://localhost/uuid-1');
    const service = createService();

    await service.evaluateQuery('how much did I spend on dining?');
    await service.evaluateQuery('what is my highest spending category?');

    expect(mockCacheService.getModelUrl).toHaveBeenCalledTimes(1);
    expect(DecisionMaker.createFromOptions).toHaveBeenCalledTimes(1);
    expect(mockDecisionMaker.close).not.toHaveBeenCalled();
  });

  it('should defer closing DecisionMaker via DestroyRef.onDestroy until in-flight evaluation finishes', async () => {
    let resolveChoice: ((value: unknown) => void) | undefined;
    mockDecisionMaker.evaluateChoice.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveChoice = resolve;
        }),
    );
    const service = createService();

    const evalPromise = service.evaluateQuery('how much did I spend on dining?');
    await vi.waitFor(() => {
      expect(mockDecisionMaker.evaluateChoice).toHaveBeenCalledTimes(1);
    });

    TestBed.resetTestingModule();
    await Promise.resolve();
    expect(mockDecisionMaker.close).not.toHaveBeenCalled();

    resolveChoice?.({
      probabilities: { relevant: 0.9, off_topic: 0.08, toxic: 0.02 },
    });
    await expect(evalPromise).resolves.toEqual({ verdict: 'relevant', source: 'decision-maker' });
    expect(mockDecisionMaker.close).toHaveBeenCalledTimes(1);
  });
});
