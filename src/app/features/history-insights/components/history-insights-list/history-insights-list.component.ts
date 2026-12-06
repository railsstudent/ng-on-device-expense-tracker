import type { AiChatState } from '@/features/history-insights/interfaces/history-insights-state.interface';
import type { Insight } from '@/core/insights/insights-response.interface';
import { ChatBubbleIconComponent } from '@/shared/ui/icons/chat-bubble-icon.component';
import { ErrorIconComponent } from '@/shared/ui/icons/error-icon.component';
import { InfoIconComponent } from '@/shared/ui/icons/info-icon.component';
import { PaymentsIconComponent } from '@/shared/ui/icons/payments-icon.component';
import { TrendingUpIconComponent } from '@/shared/ui/icons/trending-up-icon.component';
import { NgComponentOutlet } from '@angular/common';
import { Component, computed, input, type Type } from '@angular/core';

@Component({
  selector: 'app-history-insights-list',
  imports: [NgComponentOutlet, ChatBubbleIconComponent],
  template: `
    <div class="chat-insights-list">
      @if (status() === 'thinking' && insights().length === 0) {
        <div class="flex flex-col gap-3">
          <div class="chat-shimmer-card"></div>
          <div class="chat-shimmer-card"></div>
        </div>
      }

      @for (insight of insightsWithIcons(); track $index) {
        <article
          class="chat-insight-card"
          [class.chat-insight-anomaly]="insight.type === 'anomaly'"
          [class.chat-insight-saving]="insight.type === 'saving'"
          [class.chat-insight-trend]="insight.type === 'trend'"
          [class.chat-insight-default]="
            insight.type !== 'anomaly' && insight.type !== 'saving' && insight.type !== 'trend'
          "
        >
          <header class="chat-insight-card-header">
            <ng-container [ngComponentOutlet]="insight.icon" />
            <h3 class="chat-insight-card-title">{{ insight.title }}</h3>
          </header>
          <p class="chat-insight-card-desc">{{ insight.message }}</p>
        </article>
      }

      @if (showWelcomeBox()) {
        <div class="chat-welcome-box">
          <app-chat-bubble-icon class="chat-welcome-icon" />
          <p>Type a question above and click <strong>Ask Gemma</strong> to extract financial insights.</p>
        </div>
      }
    </div>
  `,
  styleUrl: './history-insights-list.component.css',
})
export class HistoryInsightsListComponent {
  readonly insights = input.required<Insight[]>();
  readonly status = input.required<AiChatState['status']>();
  readonly showWelcomeBox = input.required<boolean>();
  readonly isQueryUnsafe = input.required<boolean>();

  // Lookup map to associate categories to icon components
  protected readonly iconMap: Partial<Record<Insight['type'], Type<unknown>>> = {
    anomaly: ErrorIconComponent,
    saving: PaymentsIconComponent,
    trend: TrendingUpIconComponent,
  };

  // Resolve icons using mapped lookup
  readonly insightsWithIcons = computed(() =>
    this.insights().map((insight) => ({
      ...insight,
      icon: this.iconMap[insight.type] ?? InfoIconComponent,
    })),
  );
}
