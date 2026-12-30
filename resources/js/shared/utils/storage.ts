const STACK_SORTS = [
  'name-asc',
  'name-desc',
  'health-asc',
  'health-desc',
  'containers-asc',
  'containers-desc',
] as const;

export type StackSort = (typeof STACK_SORTS)[number];

type StorageKey =
  | 'darkMode'
  | 'sidebar_collapsed'
  | 'stacks_layout'
  | 'stacks_sort'
  | 'stacks_negative_filters_history';

interface StorageValue {
  darkMode: 'true' | 'false';
  sidebar_collapsed: 'true' | 'false';
  stacks_layout: 'compact' | 'normal';
  stacks_sort: StackSort;
  stacks_negative_filters_history: string;
}

class StorageManagerClass {
  private getItem<K extends StorageKey>(key: K): StorageValue[K] | null {
    try {
      const value = localStorage.getItem(key);
      return value as StorageValue[K] | null;
    } catch (error) {
      console.error(`[StorageManager] Failed to get ${key} from localStorage:`, error);
      return null;
    }
  }

  private setItem<K extends StorageKey>(key: K, value: StorageValue[K]): void {
    try {
      localStorage.setItem(key, String(value));
    } catch (error) {
      console.error(`[StorageManager] Failed to set ${key} in localStorage:`, error);
    }
  }

  theme = {
    set: (isDark: boolean): void => {
      this.setItem('darkMode', isDark ? 'true' : 'false');
    },

    isDark: (): boolean => {
      const value = this.getItem('darkMode');
      return value === 'true';
    },
  };

  sidebar = {
    isCollapsed: (): boolean => {
      const value = this.getItem('sidebar_collapsed');
      return value === 'true';
    },

    setCollapsed: (isCollapsed: boolean): void => {
      this.setItem('sidebar_collapsed', isCollapsed ? 'true' : 'false');
      window.dispatchEvent(new CustomEvent('sidebar-collapse-change', { detail: isCollapsed }));
    },
  };

  stacksLayout = {
    get: (): 'compact' | 'normal' => {
      const value = this.getItem('stacks_layout');
      return value === 'compact' ? 'compact' : 'normal';
    },

    set: (layout: 'compact' | 'normal'): void => {
      this.setItem('stacks_layout', layout);
    },
  };

  stacksSort = {
    get: (): StackSort => {
      const value = this.getItem('stacks_sort');
      return STACK_SORTS.find((sort) => sort === value) ?? 'name-asc';
    },

    set: (sort: StackSort): void => {
      this.setItem('stacks_sort', sort);
    },
  };

  negativeFilters = {
    getHistory: (): string[] => {
      const value = this.getItem('stacks_negative_filters_history');
      if (!value) return [];
      try {
        const parsed = JSON.parse(value);
        return Array.isArray(parsed) ? parsed : [];
      } catch {
        return [];
      }
    },

    addToHistory: (filter: string): void => {
      if (!filter.trim()) return;

      const history = this.negativeFilters.getHistory();

      const filtered = history.filter((f: string) => f !== filter);

      filtered.unshift(filter);

      const limited = filtered.slice(0, 20);

      this.setItem('stacks_negative_filters_history', JSON.stringify(limited));
    },
  };
}

export const StorageManager = new StorageManagerClass();

export default StorageManager;
