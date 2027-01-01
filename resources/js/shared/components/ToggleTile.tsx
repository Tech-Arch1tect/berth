import { cn } from '../utils/cn';

interface ToggleTileProps {
  label: string;
  selected: boolean;
  onToggle: () => void;
}

export function ToggleTile({ label, selected, onToggle }: ToggleTileProps) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onToggle}
      className={cn('min-h-[44px] cursor-pointer tile', selected ? 'tile-active' : 'tile-inactive')}
    >
      <span className="block truncate font-medium" title={label}>
        {label}
      </span>
    </button>
  );
}
