import type { NavLink } from '@/app.routes';
import { BoltIconComponent } from '@/shared/ui/icons/bolt-icon.component';
import { Component } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';

@Component({
  selector: 'app-navigation',
  imports: [RouterLink, RouterLinkActive, BoltIconComponent],
  template: `
    <header class="app-navigation">
      <div class="nav-container">
        <!-- Left Side: Logo -->
        <div class="nav-logo" routerLink="/extract">
          <app-bolt-icon class="logo-icon" />
          <span class="logo-text">Expense Tracker</span>
        </div>

        <!-- Center: Route Links -->
        <nav class="nav-links">
          @for (link of navLinks; track link.path) {
            <a
              [routerLink]="link.path"
              routerLinkActive="active"
              [routerLinkActiveOptions]="{ exact: true }"
              class="nav-item"
            >
              {{ link.label }}
            </a>
          }
        </nav>

        <!-- Right Side: Utility Icons -->
        <div class="nav-actions"></div>
      </div>
    </header>
  `,
  styleUrls: ['./navigation.component.css'],
})
export class NavigationComponent {
  // Strongly-typed list of navigation links using NavLink model from routing rules
  protected readonly navLinks: NavLink[] = [
    { label: 'Extract Expense', path: '/extract' },
    { label: 'History & Insights', path: '/history' },
  ];
}
