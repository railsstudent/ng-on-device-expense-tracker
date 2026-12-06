import { InjectionToken, inject, PLATFORM_ID } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';

/**
 * WINDOW Injection Token: Returns the browser window object, or null in SSR
 */
export const WINDOW = new InjectionToken<Window | null>('GlobalWindowToken', {
  providedIn: 'root',
  factory: () => (isPlatformBrowser(inject(PLATFORM_ID)) ? window : null),
});
