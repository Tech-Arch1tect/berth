import type { ReactNode } from 'react';
import { cn } from '../utils/cn';
import { theme } from '../theme';

export function FilterGroup({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-2">
      <h3 className={cn('px-1 text-xs font-semibold uppercase tracking-wider', theme.text.muted)}>
        {title}
      </h3>
      {children}
    </section>
  );
}

interface FilterOptionsProps<Value> {
  title: string;
  options: { value: Value; label: string; count?: number }[];
  selected: Value;
  onSelect: (value: Value) => void;
}

export function FilterOptions<Value extends string | number | undefined>({
  title,
  options,
  selected,
  onSelect,
}: FilterOptionsProps<Value>) {
  return (
    <FilterGroup title={title}>
      <div className="space-y-1">
        {options.map(({ value, label, count }) => (
          <button
            key={label}
            type="button"
            aria-pressed={selected === value}
            onClick={() => onSelect(value)}
            className={cn(
              'flex min-h-[44px] w-full items-center gap-3 rounded-lg border px-3 py-2 text-sm transition-colors',
              theme.text.standard,
              selected === value
                ? 'border-zinc-300 bg-zinc-100 dark:border-zinc-600 dark:bg-zinc-800'
                : 'border-transparent hover:bg-zinc-50 dark:hover:bg-zinc-800/50'
            )}
          >
            <span className="flex-1 text-left">{label}</span>
            {count !== undefined && (
              <span className="rounded-full bg-zinc-200 px-2 py-0.5 text-xs font-medium tabular-nums text-zinc-700 dark:bg-zinc-700 dark:text-zinc-300">
                {count.toLocaleString()}
              </span>
            )}
          </button>
        ))}
      </div>
    </FilterGroup>
  );
}
