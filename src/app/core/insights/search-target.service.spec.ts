import { GemmaEngineService } from '@/core/ai/gemma-engine.service';
import { SearchTargetService } from '@/core/insights/search-target.service';
import '@angular/compiler';
import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';

describe('SearchTargetService', () => {
  let service: SearchTargetService;

  const mockConversation = {
    sendMessage: vi.fn().mockResolvedValue({}),
    delete: vi.fn().mockResolvedValue(undefined),
  };

  const mockEngine = {
    createConversation: vi.fn().mockResolvedValue(mockConversation),
  };

  const mockGemmaEngineService = {
    getEngine: vi.fn().mockResolvedValue(mockEngine),
  };

  beforeEach(() => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [SearchTargetService, { provide: GemmaEngineService, useValue: mockGemmaEngineService }],
    });
    service = TestBed.inject(SearchTargetService);

    mockConversation.sendMessage.mockClear();
    mockConversation.delete.mockClear();
    mockEngine.createConversation.mockClear();
    mockGemmaEngineService.getEngine.mockClear();
  });

  it('should return null for blank queries without initializing the engine', async () => {
    const target = await service.extractSearchTarget('   ');

    expect(target).toBeNull();
    expect(mockGemmaEngineService.getEngine).not.toHaveBeenCalled();
  });

  it('should extract the semantic target via an ephemeral conversation and delete it', async () => {
    mockConversation.sendMessage.mockResolvedValueOnce({ content: '{"targets": "Bus ride"}' });

    const target = await service.extractSearchTarget(
      'Find Bus ride expenses and find the costs, high costs, low costs, and frequencies.',
    );

    expect(target).toEqual(['Bus ride']);
    expect(mockEngine.createConversation).toHaveBeenCalledTimes(1);
    expect(mockConversation.delete).toHaveBeenCalledTimes(1);
  });

  it('should extract multiple semantic targets when Gemma 4 returns a targets array', async () => {
    mockConversation.sendMessage.mockResolvedValueOnce({ content: '{"targets": ["coffee", "bus"]}' });

    const targets = await service.extractSearchTarget('How much did I spend on coffee and bus last month?');

    expect(targets).toEqual(['coffee', 'bus']);
    expect(mockEngine.createConversation).toHaveBeenCalledTimes(1);
    expect(mockConversation.delete).toHaveBeenCalledTimes(1);
  });

  it('should return null when Gemma 4 identifies a broad query with no specific target', async () => {
    mockConversation.sendMessage.mockResolvedValueOnce({ content: '{"targets": null}' });

    const target = await service.extractSearchTarget('What are my highest costs this month?');

    expect(target).toBeNull();
    expect(mockConversation.delete).toHaveBeenCalledTimes(1);
  });

  it('should return null when Gemma 4 returns {"targets": null}', async () => {
    mockConversation.sendMessage.mockResolvedValueOnce({ content: '{"targets": null}' });

    const targets = await service.extractSearchTarget('Summarize my monthly spending.');

    expect(targets).toBeNull();
    expect(mockConversation.delete).toHaveBeenCalledTimes(1);
  });

  it('should fall back to the trimmed raw query array and still delete the ephemeral conversation on malformed output', async () => {
    mockConversation.sendMessage.mockResolvedValueOnce({ content: 'not valid json at all' });

    const target = await service.extractSearchTarget('  Find Bus ride expenses  ');

    expect(target).toEqual(['Find Bus ride expenses']);
    expect(mockConversation.delete).toHaveBeenCalledTimes(1);
  });
});
