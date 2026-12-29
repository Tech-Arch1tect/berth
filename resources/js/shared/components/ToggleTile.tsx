import { cn } from '../utils/cn';
import { theme } from '../theme';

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
      className={cn(
        'min-h-[44px] cursor-pointer',
        theme.selectable.tileBase,
        selected ? theme.selectable.tileActive : theme.selectable.tileInactive
      )}
    >
      <span className="block truncate font-medium" title={label}>
        {label}
      </span>
    </button>
  );
}
