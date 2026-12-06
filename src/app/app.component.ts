import { ToastContainerComponent } from '@/shared/ui/components/toast/toast-container.component';
import { FooterComponent } from '@/shared/ui/layout/footer/footer.component';
import { NavigationComponent } from '@/shared/ui/layout/navigation/navigation.component';
import { Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { PwaAlertComponent } from './pwa-alert.component';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, NavigationComponent, FooterComponent, ToastContainerComponent, PwaAlertComponent],
  templateUrl: './app.component.html',
  styleUrl: './app.component.css',
})
export class AppComponent {}
