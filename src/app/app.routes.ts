import type { Routes } from '@angular/router';
import ExtractExpenseComponent from './features/expense/components/extract-expense/extract-expense.component';

const ROUTE_PATHS = {
  EXTRACT: 'extract',
  HISTORY: 'history',
} as const;

type AppRoute = `/${(typeof ROUTE_PATHS)[keyof typeof ROUTE_PATHS]}`;

export interface NavLink {
  label: string;
  path: AppRoute;
}

export const routes: Routes = [
  {
    path: '',
    redirectTo: ROUTE_PATHS.EXTRACT,
    pathMatch: 'full',
  },
  {
    path: ROUTE_PATHS.EXTRACT,
    title: 'Extract Expense',
    component: ExtractExpenseComponent,
  },
  {
    path: ROUTE_PATHS.HISTORY,
    title: 'History Insights',
    loadComponent: () => import('./features/history-insights/components/history-insights/history-insights.component'),
  },
  {
    path: '**',
    redirectTo: ROUTE_PATHS.EXTRACT,
  },
];
