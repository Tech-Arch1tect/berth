import { cn } from '../utils/cn';

interface ToggleTileProps {
  label: string;
  description?: string;
  warning?: string | null;
  mono?: boolean;
  selected: boolean;
  disabled?: boolean;
  onToggle: () => void;
}

export function ToggleTile({
  label,
  description,
  warning,
  mono,
  selected,
  disabled,
  onToggle,
}: ToggleTileProps) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      disabled={disabled}
      title={warning || description || label}
      onClick={onToggle}
      className={cn(
        'min-h-[44px] tile',
        selected ? 'tile-active' : 'tile-inactive',
        disabled ? 'tile-disabled' : 'cursor-pointer'
      )}
    >
      <span
        className={cn('block font-medium', mono ? 'break-words font-mono text-xs' : 'truncate')}
      >
        {label}
      </span>
      {description && <span className="mt-1 block text-xs opacity-70">{description}</span>}
      {warning && <span className="mt-1 block text-xs text-warning">{warning}</span>}
    </button>
  );
}
