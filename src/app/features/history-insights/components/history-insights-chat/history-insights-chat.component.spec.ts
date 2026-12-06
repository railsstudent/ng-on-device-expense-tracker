import '@angular/compiler';
import type { WritableSignal } from '@angular/core';
import { signal } from '@angular/core';
import type { ComponentFixture } from '@angular/core/testing';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { QueryGuardrailService } from '@/core/services/ai/query-guardrail.service';
import type { QueryGuardrailResult } from '@/core/services/ai/query-guardrail-result.interface';
import { HistoryInsightsChatComponent } from './history-insights-chat.component';

describe('HistoryInsightsChatComponent', () => {
  let fixture: ComponentFixture<HistoryInsightsChatComponent>;
  let component: HistoryInsightsChatComponent;
  let mockGuardrailService: {
    lastResult: WritableSignal<QueryGuardrailResult | null>;
    evaluateQuery: ReturnType<typeof vi.fn>;
  };

  async function typeAndWaitForDebounce(value: string): Promise<void> {
    const textarea = fixture.debugElement.query(By.css('textarea')).nativeElement as HTMLTextAreaElement;
    textarea.value = value;
    textarea.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    await new Promise((resolve) => setTimeout(resolve, 320));
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  beforeEach(async () => {
    const lastResult = signal<QueryGuardrailResult | null>(null);
    mockGuardrailService = {
      lastResult,
      evaluateQuery: vi.fn().mockImplementation(() => {
        const res: QueryGuardrailResult = { verdict: 'relevant', source: 'decision-maker' };
        lastResult.set(res);
        return Promise.resolve(res);
      }),
    };

    TestBed.resetTestingModule();
    await TestBed.configureTestingModule({
      imports: [HistoryInsightsChatComponent],
      providers: [{ provide: QueryGuardrailService, useValue: mockGuardrailService }],
    }).compileComponents();

    fixture = TestBed.createComponent(HistoryInsightsChatComponent);
    component = fixture.componentInstance;

    fixture.componentRef.setInput('state', { status: 'ready', error: null, streamingInsights: [] });
    fixture.componentRef.setInput('hasSearched', true);
    fixture.componentRef.setInput('hasExpenses', true);
    fixture.detectChanges();
  });

  it('should initialize with inputs and empty query', () => {
    const textarea = fixture.debugElement.query(By.css('textarea')).nativeElement as HTMLTextAreaElement;
    expect(textarea.disabled).toBe(false);
    expect(component.isSubmitDisabled()).toBe(true);
    expect(mockGuardrailService.evaluateQuery).not.toHaveBeenCalled();
  });

  it('should enforce minLength inside validateAsync without calling QueryGuardrailService', async () => {
    await typeAndWaitForDebounce('hi');

    expect(mockGuardrailService.evaluateQuery).not.toHaveBeenCalled();
    expect(component.isQueryUnsafe()).toBe(true);
    expect(component.isSubmitDisabled()).toBe(true);

    const guardrailDesc = fixture.debugElement.query(By.css('.chat-guardrail-desc')).nativeElement as HTMLElement;
    expect(guardrailDesc.textContent).toContain('at least 3 characters');
  });

  it('should show tailored off_topic message and label when guardrail returns off_topic', async () => {
    const res: QueryGuardrailResult = { verdict: 'off_topic', source: 'decision-maker' };
    mockGuardrailService.evaluateQuery.mockImplementation(() => {
      mockGuardrailService.lastResult.set(res);
      return Promise.resolve(res);
    });

    await typeAndWaitForDebounce('who won the soccer world cup?');

    expect(mockGuardrailService.evaluateQuery).toHaveBeenCalledWith('who won the soccer world cup?');
    expect(component.isQueryUnsafe()).toBe(true);
    expect(component.isSubmitDisabled()).toBe(true);

    const guardrailDesc = fixture.debugElement.query(By.css('.chat-guardrail-desc')).nativeElement as HTMLElement;
    expect(guardrailDesc.textContent).toContain('off-topic');

    const badge = fixture.debugElement.query(By.css('.chat-guardrail-badge')).nativeElement as HTMLElement;
    expect(badge.textContent?.trim()).toBe('off_topic');
  });

  it('should show fallback prefix in badge when guardrail uses fallback', async () => {
    const res: QueryGuardrailResult = { verdict: 'toxic', source: 'fallback' };
    mockGuardrailService.evaluateQuery.mockImplementation(() => {
      mockGuardrailService.lastResult.set(res);
      return Promise.resolve(res);
    });

    await typeAndWaitForDebounce('stupid useless app');

    expect(mockGuardrailService.evaluateQuery).toHaveBeenCalledWith('stupid useless app');
    expect(component.isQueryUnsafe()).toBe(true);
    expect(component.isSubmitDisabled()).toBe(true);

    const guardrailDesc = fixture.debugElement.query(By.css('.chat-guardrail-desc')).nativeElement as HTMLElement;
    expect(guardrailDesc.textContent).toContain('unsafe or inappropriate');

    const badge = fixture.debugElement.query(By.css('.chat-guardrail-badge')).nativeElement as HTMLElement;
    expect(badge.textContent?.trim()).toBe('fallback: toxic');
  });

  it('should disable submit while async validation is pending', async () => {
    let resolveVerdict!: (value: { verdict: 'relevant'; source: 'decision-maker' }) => void;
    mockGuardrailService.evaluateQuery.mockImplementation(
      () =>
        new Promise<{ verdict: 'relevant'; source: 'decision-maker' }>((resolve) => {
          resolveVerdict = resolve;
        }),
    );

    const textarea = fixture.debugElement.query(By.css('textarea')).nativeElement as HTMLTextAreaElement;
    textarea.value = 'what is my dining spend?';
    textarea.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    await new Promise((resolve) => setTimeout(resolve, 320));
    fixture.detectChanges();

    expect(component.isQueryPending()).toBe(true);
    expect(component.isSubmitDisabled()).toBe(true);

    resolveVerdict({ verdict: 'relevant', source: 'decision-maker' });
    await fixture.whenStable();
    fixture.detectChanges();

    expect(component.isQueryPending()).toBe(false);
    expect(component.isQueryUnsafe()).toBe(false);
    expect(component.isSubmitDisabled()).toBe(false);
  });

  it('should emit safe query on form submit and display relevant label when guardrail returns relevant', async () => {
    const res: QueryGuardrailResult = { verdict: 'relevant', source: 'decision-maker' };
    mockGuardrailService.evaluateQuery.mockImplementation(() => {
      mockGuardrailService.lastResult.set(res);
      return Promise.resolve(res);
    });
    const askGemmaSpy = vi.spyOn(component.askGemma, 'emit');

    await typeAndWaitForDebounce('what is my highest category expense?');

    expect(component.isQueryUnsafe()).toBe(false);
    expect(component.isSubmitDisabled()).toBe(false);

    const badge = fixture.debugElement.query(By.css('.chat-guardrail-badge')).nativeElement as HTMLElement;
    expect(badge.textContent?.trim()).toBe('relevant');

    const form = fixture.debugElement.query(By.css('form'));
    form.triggerEventHandler('submit', new Event('submit'));
    fixture.detectChanges();
    await fixture.whenStable();

    expect(askGemmaSpy).toHaveBeenCalledWith('what is my highest category expense?');
  });
});
