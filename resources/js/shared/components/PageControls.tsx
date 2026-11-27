import { cn } from '../utils/cn';
import { theme } from '../theme';

interface PageControlsProps {
  page: number;
  totalPages: number;
  onPageChange: (page: number) => void;
  className?: string;
}

const buttonClass = cn(
  'min-h-[44px] rounded-lg border px-4 text-sm font-medium transition-colors',
  'border-zinc-300 hover:bg-zinc-100 dark:border-zinc-600 dark:hover:bg-zinc-700',
  'disabled:cursor-not-allowed disabled:opacity-50',
  theme.text.standard
);

export function PageControls({ page, totalPages, onPageChange, className }: PageControlsProps) {
  if (totalPages <= 1) return null;
  return (
    <div className={cn('flex items-center justify-between', className)}>
      <button
        type="button"
        onClick={() => onPageChange(page - 1)}
        disabled={page <= 1}
        className={buttonClass}
      >
        Previous
      </button>
      <span className={cn('text-sm tabular-nums', theme.text.muted)}>
        Page {page} of {totalPages}
      </span>
      <button
        type="button"
        onClick={() => onPageChange(page + 1)}
        disabled={page >= totalPages}
        className={buttonClass}
      >
        Next
      </button>
    </div>
  );
}
