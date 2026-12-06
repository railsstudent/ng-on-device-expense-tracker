import '@angular/compiler';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { AppComponent } from './app.component';
import { DatabaseService } from './core/db/database.service';
import { PwaService } from './pwa.service';
import { signal } from '@angular/core';

describe('AppComponent', () => {
  let mockDatabaseService: Partial<DatabaseService>;
  let mockPwaService: Partial<PwaService>;

  beforeEach(async () => {
    mockDatabaseService = {
      isConnected: signal(true),
    } as unknown as Partial<DatabaseService>;

    mockPwaService = {
      status: signal('Active (Scope: /)'),
    } as unknown as Partial<PwaService>;

    await TestBed.configureTestingModule({
      imports: [AppComponent],
      providers: [
        provideRouter([]),
        { provide: DatabaseService, useValue: mockDatabaseService },
        { provide: PwaService, useValue: mockPwaService },
      ],
    }).compileComponents();
  });

  it('should create the app', () => {
    const fixture = TestBed.createComponent(AppComponent);
    const app = fixture.componentInstance;
    expect(app).toBeTruthy();
  });
});
