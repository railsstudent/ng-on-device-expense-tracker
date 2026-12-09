import { WINDOW } from '@/core/tokens/window.const';
import '@angular/compiler';
import { TestBed } from '@angular/core/testing';
import { Engine, hasGlobalLiteRtLmPromise, loadLiteRtLm } from '@litert-lm/core';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AiModelCacheService } from './ai-model-cache.service';
import { AI_MODEL_IDS } from './ai-model.const';
import { GemmaEngineService } from './gemma-engine.service';

vi.mock('@litert-lm/core');

describe('GemmaEngineService', () => {
  let service: GemmaEngineService;

  const mockCacheService = {
    getModelUrl: vi.fn(),
  };

  const mockEngineInstance = {
    delete: vi.fn().mockResolvedValue(undefined),
  };

  const mockWindow: Partial<Window> = {
    document: { baseURI: 'https://railsstudent.github.io/ng-on-device-expense-tracker/' } as Document,
  };

  beforeEach(() => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        GemmaEngineService,
        { provide: AiModelCacheService, useValue: mockCacheService },
        { provide: WINDOW, useValue: mockWindow },
      ],
    });

    service = TestBed.inject(GemmaEngineService);

    vi.clearAllMocks();
    mockCacheService.getModelUrl.mockReset();
    mockEngineInstance.delete.mockClear();

    // Default mock implementation for Engine.create and WASM loader
    vi.mocked(hasGlobalLiteRtLmPromise).mockReturnValue(false);
    vi.mocked(loadLiteRtLm).mockResolvedValue({} as never);
    vi.mocked(Engine.create).mockResolvedValue(mockEngineInstance as unknown as Engine);
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });

  it('should successfully load and initialize engine with GEMMA_4 model ID when cached', async () => {
    mockCacheService.getModelUrl.mockResolvedValue('blob:http://localhost/gemma4');

    const engine = await service.getEngine();
    expect(engine).toBe(mockEngineInstance as unknown as Engine);
    expect(mockCacheService.getModelUrl).toHaveBeenCalledTimes(1);
    expect(mockCacheService.getModelUrl).toHaveBeenCalledWith(AI_MODEL_IDS.GEMMA_4);
    expect(Engine.create).toHaveBeenCalledWith({
      model: 'blob:http://localhost/gemma4',
      mainExecutorSettings: {
        maxNumTokens: 4096,
      },
    });
  });

  it('should return the same cached promise when getEngine is called concurrently', async () => {
    mockCacheService.getModelUrl.mockResolvedValue('blob:http://localhost/gemma4');

    const [engine1, engine2] = await Promise.all([service.getEngine(), service.getEngine()]);

    expect(engine1).toBe(mockEngineInstance as unknown as Engine);
    expect(engine2).toBe(mockEngineInstance as unknown as Engine);
    expect(mockCacheService.getModelUrl).toHaveBeenCalledTimes(1);
    expect(mockCacheService.getModelUrl).toHaveBeenCalledWith(AI_MODEL_IDS.GEMMA_4);
    expect(Engine.create).toHaveBeenCalledTimes(1);
  });

  it('should reset the initialization promise and throw error when weights are not cached yet', async () => {
    mockCacheService.getModelUrl.mockResolvedValue(null);

    await expect(service.getEngine()).rejects.toThrow(
      'Gemma 4 local weights are not cached in the browser yet. Please download them first.',
    );

    mockCacheService.getModelUrl.mockResolvedValue('blob:http://localhost/gemma4');
    const engine = await service.getEngine();
    expect(engine).toBe(mockEngineInstance as unknown as Engine);
    expect(mockCacheService.getModelUrl).toHaveBeenCalledTimes(2);
  });

  it('should clean up engine resources on deleteEngine and via DestroyRef teardown', async () => {
    mockCacheService.getModelUrl.mockResolvedValue('blob:http://localhost/gemma4');

    const engine = await service.getEngine();
    expect(engine).toBe(mockEngineInstance as unknown as Engine);

    await service.deleteEngine();
    expect(mockEngineInstance.delete).toHaveBeenCalledTimes(1);

    const engine2 = await service.getEngine();
    expect(engine2).toBe(mockEngineInstance as unknown as Engine);
    expect(mockCacheService.getModelUrl).toHaveBeenCalledTimes(2);

    // Trigger DestroyRef.onDestroy by resetting the TestBed injector
    TestBed.resetTestingModule();
    expect(mockEngineInstance.delete).toHaveBeenCalledTimes(2);
  });

  it('should load local LiteRT-LM WASM from baseURI before Engine.create when not yet loaded', async () => {
    mockCacheService.getModelUrl.mockResolvedValue('blob:http://localhost/gemma4');
    vi.mocked(hasGlobalLiteRtLmPromise).mockReturnValue(false);

    await service.getEngine();

    expect(loadLiteRtLm).toHaveBeenCalledTimes(1);
    expect(loadLiteRtLm).toHaveBeenCalledWith(
      'https://railsstudent.github.io/ng-on-device-expense-tracker/wasm-litertlm',
    );
    expect(vi.mocked(loadLiteRtLm).mock.invocationCallOrder[0]).toBeLessThan(
      vi.mocked(Engine.create).mock.invocationCallOrder[0],
    );
  });

  it('should skip loadLiteRtLm when LiteRT-LM is already loading or loaded', async () => {
    mockCacheService.getModelUrl.mockResolvedValue('blob:http://localhost/gemma4');
    vi.mocked(hasGlobalLiteRtLmPromise).mockReturnValue(true);

    const engine = await service.getEngine();

    expect(engine).toBe(mockEngineInstance as unknown as Engine);
    expect(loadLiteRtLm).not.toHaveBeenCalled();
    expect(Engine.create).toHaveBeenCalledTimes(1);
  });

  it('should fall back to relative wasm-litertlm path when WINDOW is null', async () => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        GemmaEngineService,
        { provide: AiModelCacheService, useValue: mockCacheService },
        { provide: WINDOW, useValue: null },
      ],
    });
    const serviceWithoutWindow = TestBed.inject(GemmaEngineService);
    mockCacheService.getModelUrl.mockResolvedValue('blob:http://localhost/gemma4');

    await serviceWithoutWindow.getEngine();

    expect(loadLiteRtLm).toHaveBeenCalledWith('wasm-litertlm');
  });
});
