import { Component } from '@angular/core';

@Component({
  selector: 'app-chevron-left-icon',
  host: { class: 'app-icon', 'aria-hidden': 'true' },
  template: `
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M15.41 7.41 14 6l-6 6 6 6 1.41-1.41L10.83 12z" />
    </svg>
  `,
})
export class ChevronLeftIconComponent {}
