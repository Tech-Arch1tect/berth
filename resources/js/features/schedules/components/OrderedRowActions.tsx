import {
  ArrowDownIcon,
  ArrowUpIcon,
  DocumentDuplicateIcon,
  XMarkIcon,
} from '@heroicons/react/24/outline';
import { Button } from '../../../shared/components/Button';
import { moveItem } from '../scheduleForm';

interface OrderedRowActionsProps<T> {
  items: T[];
  index: number;
  label: string;
  onChange: (items: T[]) => void;
  onDuplicate?: () => void;
}

export function OrderedRowActions<T>({
  items,
  index,
  label,
  onChange,
  onDuplicate,
}: OrderedRowActionsProps<T>) {
  return (
    <div className="flex flex-wrap items-center gap-1">
      <Button
        icon={ArrowUpIcon}
        disabled={index === 0}
        onClick={() => onChange(moveItem(items, index, -1))}
        aria-label={`Move ${label} up`}
      >
        Up
      </Button>
      <Button
        icon={ArrowDownIcon}
        disabled={index === items.length - 1}
        onClick={() => onChange(moveItem(items, index, 1))}
        aria-label={`Move ${label} down`}
      >
        Down
      </Button>
      {onDuplicate && (
        <Button
          icon={DocumentDuplicateIcon}
          onClick={onDuplicate}
          aria-label={`Duplicate ${label}`}
        >
          Duplicate
        </Button>
      )}
      <Button
        icon={XMarkIcon}
        onClick={() => onChange(items.filter((_, i) => i !== index))}
        aria-label={`Remove ${label}`}
      >
        Remove
      </Button>
    </div>
  );
}
