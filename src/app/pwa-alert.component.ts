import { PwaService } from '@/pwa.service';
import { CloseIconComponent } from '@/shared/ui/icons/close-icon.component';
import { SystemUpdateAltIconComponent } from '@/shared/ui/icons/system-update-alt-icon.component';
import { Component, inject, linkedSignal } from '@angular/core';

@Component({
  selector: 'app-pwa-alert',
  imports: [SystemUpdateAltIconComponent, CloseIconComponent],
  template: `
    @if (updateAvailable() && !isDismissed()) {
      <div class="pwa-alert-container">
        <app-system-update-alt-icon class="pwa-alert-icon" />
        <div class="pwa-alert-text">New version</div>
        <div class="pwa-alert-actions">
          <button (click)="reloadApp()" class="pwa-alert-btn-reload" aria-label="Reload">Reload</button>
          <button (click)="dismissAlert()" class="pwa-alert-btn-dismiss" aria-label="Dismiss">
            <app-close-icon class="size-4" />
          </button>
        </div>
      </div>
    }
  `,
  styleUrl: './pwa-alert.component.css',
})
export class PwaAlertComponent {
  readonly #pwaService = inject(PwaService);

  readonly updateAvailable = this.#pwaService.updateAvailable;
  readonly isDismissed = linkedSignal({
    source: this.updateAvailable,
    computation: () => false,
  });

  dismissAlert(): void {
    this.isDismissed.set(true);
  }

  async reloadApp(): Promise<void> {
    await this.#pwaService.reloadApp();
  }
}
