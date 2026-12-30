import { cn } from '../utils/cn';
import { theme } from '../theme';

export type ChipTone = 'success' | 'danger' | 'warning' | 'info';

interface FilterChipProps {
  tone?: ChipTone;
  active: boolean;
  onClick: () => void;
  children: string;
}

export function FilterChip({ tone, active, onClick, children }: FilterChipProps) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        'min-h-[44px] rounded-full border px-3 font-mono text-xs transition-colors',
        theme.text[tone ?? 'muted'],
        active
          ? 'border-teal-500 bg-teal-50 dark:bg-teal-900/30'
          : 'border-zinc-200 hover:border-zinc-400 dark:border-zinc-700 dark:hover:border-zinc-500'
      )}
    >
      {children}
    </button>
  );
}
