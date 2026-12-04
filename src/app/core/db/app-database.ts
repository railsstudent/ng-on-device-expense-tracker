import { Service } from '@angular/core';
import Dexie, { type Table } from 'dexie';
import type { Expense } from '@/shared/interfaces/expense.interface';

/**
 * AppDatabase class: Dexie-based schema definition.
 */
@Service()
export class AppDatabase extends Dexie {
  public expenses!: Table<Expense, number>;

  constructor() {
    super('expenses_tracker_db');
    this.version(2).stores({
      expenses: '++id, merchantName, transactionDate, category',
    });
  }
}
