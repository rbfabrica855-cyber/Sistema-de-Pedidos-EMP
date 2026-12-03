import { Injectable } from '@angular/core';

export type EmpTheme = 'dark' | 'light';

@Injectable({
  providedIn: 'root',
})
export class ThemeService {
  private readonly storageKey = 'emp_theme';
  private currentTheme: EmpTheme = 'dark';

  constructor() {
    this.initTheme();
  }

  private initTheme(): void {
    const saved =
      typeof localStorage !== 'undefined'
        ? (localStorage.getItem(this.storageKey) as EmpTheme | null)
        : null;
    this.setTheme(saved === 'light' ? 'light' : 'dark');
  }

  get theme(): EmpTheme {
    return this.currentTheme;
  }

  get isDark(): boolean {
    return this.currentTheme === 'dark';
  }

  setTheme(theme: EmpTheme): void {
    this.currentTheme = theme;
    if (typeof document !== 'undefined') {
      document.documentElement.setAttribute('data-theme', theme);
    }
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(this.storageKey, theme);
    }
  }

  toggleTheme(): void {
    this.setTheme(this.currentTheme === 'dark' ? 'light' : 'dark');
  }
}
