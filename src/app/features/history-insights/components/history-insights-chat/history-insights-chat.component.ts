import type { QueryGuardrailResult } from '@/core/guardrail/query-guardrail-result.interface';
import type { QueryGuardrailVerdict } from '@/core/guardrail/query-guardrail-verdict.type';
import { QueryGuardrailService } from '@/core/guardrail/query-guardrail.service';
import { HistoryInsightsListComponent } from '@/features/history-insights/components/history-insights-list/history-insights-list.component';
import { HistoryInsightsStatusComponent } from '@/features/history-insights/components/history-insights-status/history-insights-status.component';
import type { AiChatState } from '@/features/history-insights/interfaces/history-insights-state.interface';
import { AutoAwesomeIconComponent } from '@/shared/ui/icons/auto-awesome-icon.component';
import { GavelIconComponent } from '@/shared/ui/icons/gavel-icon.component';
import { Component, computed, inject, input, output, resource, signal } from '@angular/core';
import { debounce, disabled, form, FormField, submit, validateAsync } from '@angular/forms/signals';

const QUERY_DEBOUNCE_MS = 300;
const MIN_QUERY_LENGTH = 3;

type GuardrailValidationResult = { kind: 'minLength' } | QueryGuardrailResult;

const GUARDRAIL_ERROR_MESSAGES: Record<Exclude<QueryGuardrailVerdict, 'relevant'> | 'minLength', string> = {
  minLength: 'Please enter at least 3 characters to ask Gemma about your expenses.',
  off_topic: 'Please ask a financial question related to your expense ledger (off-topic prompts are ignored).',
  toxic: 'Your prompt was flagged as unsafe or inappropriate. Please rephrase your question respectfully.',
};

@Component({
  selector: 'app-history-insights-chat',
  imports: [
    HistoryInsightsStatusComponent,
    HistoryInsightsListComponent,
    FormField,
    AutoAwesomeIconComponent,
    GavelIconComponent,
  ],
  templateUrl: './history-insights-chat.component.html',
  styleUrls: ['./history-insights-chat.component.css'],
})
export class HistoryInsightsChatComponent {
  readonly #guardrailService = inject(QueryGuardrailService);

  readonly state = input.required<AiChatState>();
  readonly hasSearched = input.required<boolean>();
  readonly hasExpenses = input.required<boolean>();

  readonly streamingInsights = computed(() => this.state().streamingInsights);
  readonly status = computed(() => this.state().status);
  readonly error = computed(() => this.state().error);

  readonly askGemma = output<string>();

  // Local Signal-based Form state with localized query (Rule 9 & Rule 12 compliant)
  protected readonly formModel = signal({
    query: '',
  });

  // Chat is disabled if there are no search results, no expenses, or if Gemma is preparing
  readonly isChatDisabled = computed(
    () => !this.hasSearched() || !this.hasExpenses() || ['priming', 'initializing'].includes(this.status()),
  );

  // Signal Form definition with 300ms input debounce, conditional disabled rule, and async guardrail validation
  protected readonly chatForm = form(this.formModel, (s) => {
    debounce(s.query, QUERY_DEBOUNCE_MS);
    disabled(s.query, { when: () => this.isChatDisabled() });
    validateAsync(s.query, {
      params: ({ value }) => value().trim() || undefined,
      factory: (params) =>
        resource({
          params: () => params(),
          loader: async ({ params: query }): Promise<GuardrailValidationResult> =>
            query.length < MIN_QUERY_LENGTH ? { kind: 'minLength' } : this.#guardrailService.evaluateQuery(query),
        }),
      onSuccess: (result) => {
        if ('kind' in result) {
          return { kind: 'minLength', message: GUARDRAIL_ERROR_MESSAGES.minLength };
        }
        return result.verdict === 'relevant'
          ? null
          : { kind: result.verdict, message: GUARDRAIL_ERROR_MESSAGES[result.verdict] };
      },
      onError: () => ({
        kind: 'guardrailError',
        message: 'Unable to validate prompt right now. Please try again.',
      }),
    });
  });

  // Reactive helper for the trimmed user query (Rule 5 arrow shortcut)
  readonly trimmedQuery = computed(() => this.formModel().query.trim());

  readonly isQueryPending = computed(() => this.chatForm.query().pending());
  readonly isQueryUnsafe = computed(() => !!this.trimmedQuery() && this.chatForm.query().invalid());
  readonly queryErrorMessage = computed(() => this.chatForm.query().errors()[0]?.message ?? '');
  readonly guardrailLabel = computed(() => {
    const firstErrorKind = this.chatForm.query().errors()[0]?.kind;
    if (!this.trimmedQuery() || this.isQueryPending() || firstErrorKind === 'minLength') {
      return '';
    }
    const result = this.#guardrailService.lastResult();
    if (!result) {
      return '';
    }
    return result.source === 'fallback' ? `fallback: ${result.verdict}` : result.verdict;
  });

  // Computed signals for submit button disabled state (Rule 5 arrow shortcut)
  readonly isSubmitDisabled = computed(
    () =>
      !this.trimmedQuery() ||
      this.isQueryPending() ||
      this.isQueryUnsafe() ||
      this.isChatDisabled() ||
      this.status() === 'thinking',
  );

  // Computed signal to determine when to show the initial welcome box (Rule 5 arrow shortcut)
  readonly showWelcomeBox = computed(
    () =>
      !this.isChatDisabled() && !this.isQueryUnsafe() && this.status() === 'ready' && !this.streamingInsights().length,
  );

  protected onSubmit(event: Event): void {
    event.preventDefault();
    submit(this.chatForm, () => Promise.resolve(this.askGemma.emit(this.trimmedQuery()))).catch((err) => {
      console.error('Failed to submit chat query:', err);
    });
  }
}
