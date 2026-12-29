import type { AiModelId } from '@/core/ai/ai-model.const';
import { AI_MODEL_IDS, AI_MODEL_URLS } from '@/core/ai/ai-model.const';
import { ManagedModelSession } from '@/core/ai/managed-model-session';
import '@angular/compiler';
import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';

interface FakeSession {
  close: ReturnType<typeof vi.fn<() => void>>;
  run: ReturnType<typeof vi.fn<() => Promise<string>>>;
}

describe('ManagedModelSession', () => {
  let createSessionSpy: ReturnType<typeof vi.fn<(id: AiModelId) => Promise<FakeSession | null>>>;
  let fakeSession: FakeSession;

  function createManagedSession(): ManagedModelSession<FakeSession> {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({});
    return TestBed.runInInjectionContext(() => new ManagedModelSession<FakeSession>(createSessionSpy));
  }

  beforeEach(() => {
    vi.clearAllMocks();
    fakeSession = {
      close: vi.fn(),
      run: vi.fn().mockResolvedValue('ok'),
    };
    createSessionSpy = vi.fn<(id: AiModelId) => Promise<FakeSession | null>>().mockResolvedValue(fakeSession);
  });

  it('should initialize the session once for concurrent calls', async () => {
    const manager = createManagedSession();

    const results = await Promise.all([
      manager.withSession(AI_MODEL_IDS.GUARDRAIL, (session) => session.run(), 'fallback'),
      manager.withSession(AI_MODEL_IDS.GUARDRAIL, (session) => session.run(), 'fallback'),
    ]);

    expect(results).toEqual(['ok', 'ok']);
    expect(createSessionSpy).toHaveBeenCalledTimes(1);
    expect(createSessionSpy).toHaveBeenCalledWith(AI_MODEL_IDS.GUARDRAIL);
  });

  it('should return fallback and allow retry when createSession returns null', async () => {
    createSessionSpy.mockResolvedValueOnce(null).mockResolvedValueOnce(fakeSession);
    const manager = createManagedSession();

    const first = await manager.withSession(AI_MODEL_IDS.GUARDRAIL, (session) => session.run(), 'unavailable');
    const second = await manager.withSession(AI_MODEL_IDS.GUARDRAIL, (session) => session.run(), 'unavailable');

    expect(first).toBe('unavailable');
    expect(second).toBe('ok');
    expect(createSessionSpy).toHaveBeenCalledTimes(2);
  });

  it('should reset state when createSession rejects so subsequent calls can retry', async () => {
    createSessionSpy.mockRejectedValueOnce(new Error('WASM init failed')).mockResolvedValueOnce(fakeSession);
    const manager = createManagedSession();

    await expect(manager.withSession(AI_MODEL_IDS.GUARDRAIL, (session) => session.run(), 'fallback')).rejects.toThrow(
      'WASM init failed',
    );
    await expect(manager.withSession(AI_MODEL_IDS.GUARDRAIL, (session) => session.run(), 'fallback')).resolves.toBe(
      'ok',
    );
    expect(createSessionSpy).toHaveBeenCalledTimes(2);
  });

  it('should close the previous session when the model URL changes', async () => {
    const secondSession: FakeSession = {
      close: vi.fn(),
      run: vi.fn().mockResolvedValue('second'),
    };
    createSessionSpy.mockResolvedValueOnce(fakeSession).mockResolvedValueOnce(secondSession);
    const manager = createManagedSession();

    await expect(manager.withSession(AI_MODEL_IDS.GUARDRAIL, (session) => session.run(), 'fallback')).resolves.toBe(
      'ok',
    );

    const originalUrl = AI_MODEL_URLS[AI_MODEL_IDS.EXPENSE_EMBEDDER];
    AI_MODEL_URLS[AI_MODEL_IDS.EXPENSE_EMBEDDER] = 'https://example.com/updated-embedder.litertlm';
    try {
      await expect(
        manager.withSession(AI_MODEL_IDS.EXPENSE_EMBEDDER, (session) => session.run(), 'fallback'),
      ).resolves.toBe('second');
      expect(fakeSession.close).toHaveBeenCalledTimes(1);
    } finally {
      AI_MODEL_URLS[AI_MODEL_IDS.EXPENSE_EMBEDDER] = originalUrl;
    }
  });

  it('should defer closing the session until an in-flight withSession call finishes', async () => {
    let resolveInit!: (session: FakeSession) => void;
    createSessionSpy.mockImplementationOnce(
      () =>
        new Promise<FakeSession>((resolve) => {
          resolveInit = resolve;
        }),
    );

    const manager = createManagedSession();
    const pendingRun = manager.withSession(AI_MODEL_IDS.EXPENSE_EMBEDDER, (session) => session.run(), 'fallback');

    TestBed.resetTestingModule();
    expect(fakeSession.close).not.toHaveBeenCalled();

    resolveInit(fakeSession);
    await expect(pendingRun).resolves.toBe('ok');
    expect(fakeSession.close).toHaveBeenCalledTimes(1);
  });
});
