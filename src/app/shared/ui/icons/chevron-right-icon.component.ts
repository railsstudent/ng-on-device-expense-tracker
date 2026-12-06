import { Component } from '@angular/core';

@Component({
  selector: 'app-chevron-right-icon',
  host: { class: 'app-icon', 'aria-hidden': 'true' },
  template: `
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M10 6 8.59 7.41 13.17 12l-4.58 4.59L10 18l6-6z" />
    </svg>
  `,
})
export class ChevronRightIconComponent {}
