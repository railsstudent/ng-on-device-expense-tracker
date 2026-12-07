import type {
  HeaderConfig,
  TableSortState,
} from '@/features/history-insights/interfaces/history-insights-state.interface';
import { HistoryMobileSortComponent } from '@/features/history-insights/components/history-mobile-sort/history-mobile-sort.component';
import type { Expense } from '@/shared/interfaces/expense.interface';
import { CalendarMonthIconComponent } from '@/shared/ui/icons/calendar-month-icon.component';
import { ChevronLeftIconComponent } from '@/shared/ui/icons/chevron-left-icon.component';
import { ChevronRightIconComponent } from '@/shared/ui/icons/chevron-right-icon.component';
import { DeleteIconComponent } from '@/shared/ui/icons/delete-icon.component';
import { ErrorIconComponent } from '@/shared/ui/icons/error-icon.component';
import { ExpandLessIconComponent } from '@/shared/ui/icons/expand-less-icon.component';
import { ExpandMoreIconComponent } from '@/shared/ui/icons/expand-more-icon.component';
import { UnfoldMoreIconComponent } from '@/shared/ui/icons/unfold-more-icon.component';
import { CurrencyPipe, NgComponentOutlet } from '@angular/common';
import { Component, computed, inject, input, linkedSignal, output, signal, type Type } from '@angular/core';
import { HistoryResultTableService } from './services/history-result-table.service';

const PAGE_SIZE_SMALL = 5;
const DEFAULT_PAGE_SIZE = 10;
const PAGE_SIZE_MEDIUM = 20;
const PAGE_SIZE_LARGE = 50;

const SORT_ICON_COMPONENTS: Record<string, Type<unknown>> = {
  expand_less: ExpandLessIconComponent,
  expand_more: ExpandMoreIconComponent,
  unfold_more: UnfoldMoreIconComponent,
};

@Component({
  selector: 'app-history-result-table',
  imports: [
    CurrencyPipe,
    NgComponentOutlet,
    HistoryMobileSortComponent,
    CalendarMonthIconComponent,
    ErrorIconComponent,
    DeleteIconComponent,
    ChevronLeftIconComponent,
    ChevronRightIconComponent,
  ],
  templateUrl: './history-result-table.component.html',
  styleUrls: ['./history-result-table.component.css'],
})
export class HistoryResultTableComponent {
  readonly #tableService = inject(HistoryResultTableService);

  // Pure data input; table state, paging, and sorting are completely encapsulated internally
  readonly expenses = input.required<Expense[]>();
  readonly hasSearched = input.required<boolean>();
  readonly highlightedIds = input.required<Set<number>>();

  readonly deleteRequest = output<Expense>();

  readonly pageSizes = [PAGE_SIZE_SMALL, DEFAULT_PAGE_SIZE, PAGE_SIZE_MEDIUM, PAGE_SIZE_LARGE];

  readonly headers: HeaderConfig[] = [
    { key: 'merchantName', label: 'Merchant / 商家' },
    { key: 'amount', label: 'Amount / 金額', alignRight: true },
    { key: 'transactionDate', label: 'Date / 交易日期' },
    { key: 'category', label: 'Category / 類別' },
  ];

  // Local state signal for coupled sorting parameters
  readonly sortState = signal<TableSortState>({ column: '', direction: 'none' });

  // Local state signal for page size
  readonly pageSize = signal(DEFAULT_PAGE_SIZE);

  // Derive and sort expenses internally (Rule 5)
  readonly sortedExpenses = computed(() => this.#tableService.sortExpenses(this.expenses(), this.sortState()));

  // Derived properties for template
  readonly totalCount = computed(() => this.sortedExpenses().length);
  readonly totalPages = computed(() => Math.max(1, Math.ceil(this.totalCount() / this.pageSize())));

  // Use state-of-the-art linkedSignal to self-correct/clamp the active currentPage when records or page sizes change
  readonly currentPage = linkedSignal<{ count: number; size: number }, number>({
    source: () => ({ count: this.totalCount(), size: this.pageSize() }),
    computation: (source, previous) => {
      if (!previous) {
        return 1;
      }
      const maxPages = Math.max(1, Math.ceil(source.count / source.size));
      return Math.min(previous.value, maxPages);
    },
  });

  readonly paginatedExpenses = computed(() =>
    this.#tableService.paginateExpenses(this.sortedExpenses(), this.pageSize(), this.currentPage()),
  );

  readonly itemRangeLabel = computed(() =>
    this.#tableService.getItemRangeLabel(this.currentPage(), this.pageSize(), this.totalCount()),
  );

  // Pre-computed dictionary map of column sort icon components
  readonly sortIcons = computed(() => {
    const iconNames = this.#tableService.getSortIconMap(this.sortState());
    return Object.fromEntries(
      Object.entries(iconNames).map(([key, name]) => [key, SORT_ICON_COMPONENTS[name] ?? UnfoldMoreIconComponent]),
    ) as Record<keyof Expense, Type<unknown>>;
  });

  protected onSort(col: keyof Expense): void {
    const current = this.sortState();

    if (current.column === col) {
      const nextDir = this.#tableService.getNextSortDirection(current.direction);
      this.sortState.set({
        column: nextDir === 'none' ? '' : col,
        direction: nextDir,
      });
    } else {
      this.sortState.set({
        column: col,
        direction: 'asc',
      });
    }
  }

  protected onPageSizeChange(event: Event): void {
    const target = event.target as HTMLSelectElement;
    this.pageSize.set(+target.value);
    this.currentPage.set(1);
  }

  protected prevPage(): void {
    if (this.currentPage() > 1) {
      this.currentPage.set(this.currentPage() - 1);
    }
  }

  protected nextPage(): void {
    if (this.currentPage() < this.totalPages()) {
      this.currentPage.set(this.currentPage() + 1);
    }
  }
}
