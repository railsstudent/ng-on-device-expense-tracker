import { Component } from '@angular/core';

@Component({
  selector: 'app-expand-less-icon',
  host: { class: 'app-icon', 'aria-hidden': 'true' },
  template: `
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="m12 8-6 6 1.41 1.41L12 10.83l4.59 4.58L18 14z" />
    </svg>
  `,
})
export class ExpandLessIconComponent {}
