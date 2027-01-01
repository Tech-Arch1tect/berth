import { useState, type ReactNode } from 'react';
import {
  ChevronDownIcon,
  ChevronRightIcon,
  PlusIcon,
  TrashIcon,
} from '@heroicons/react/24/outline';

interface FieldSectionProps {
  title: string;
  action?: ReactNode;
  empty?: string | false;
  hint?: string;
  nested?: boolean;
  children?: ReactNode;
}

export function FieldSection({ title, action, empty, hint, nested, children }: FieldSectionProps) {
  return (
    <div role="group" aria-label={title} className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <span className={nested ? 'text-xs font-medium text-subtle' : 'compact-heading'}>
          {title}
        </span>
        {action}
      </div>
      {empty && <p className="text-sm italic text-muted">{empty}</p>}
      {children}
      {hint && <p className="text-xs text-subtle">{hint}</p>}
    </div>
  );
}

interface ActionProps {
  onClick: () => void;
}

export function AddButton({ label = 'Add', ...button }: ActionProps & { label?: string }) {
  return (
    <button type="button" {...button} className="compact-add-button">
      <PlusIcon className="h-3 w-3" />
      {label}
    </button>
  );
}

export function ClearButton({ label = 'Clear All', ...button }: ActionProps & { label?: string }) {
  return (
    <button type="button" {...button} className="compact-clear-button">
      {label}
    </button>
  );
}

export function RemoveButton({ label, ...button }: ActionProps & { label: string }) {
  return (
    <button
      type="button"
      {...button}
      aria-label={label}
      title={label}
      className="compact-remove-button"
    >
      <TrashIcon className="h-4 w-4" />
    </button>
  );
}

interface AddSelectProps {
  label: string;
  options: string[];
  onAdd: (option: string) => void;
}

export function AddSelect({ label, options, onAdd }: AddSelectProps) {
  if (options.length === 0) return null;
  return (
    <select
      aria-label={label}
      value=""
      onChange={(event) => onAdd(event.target.value)}
      className="compact-select-small"
    >
      <option value="" disabled>
        + {label}
      </option>
      {options.map((option) => (
        <option key={option} value={option}>
          {option}
        </option>
      ))}
    </select>
  );
}

interface DisclosureProps {
  title: ReactNode;
  action?: ReactNode;
  defaultOpen?: boolean;
  children: ReactNode;
}

export function Disclosure({ title, action, defaultOpen = false, children }: DisclosureProps) {
  const [open, setOpen] = useState(defaultOpen);
  const Chevron = open ? ChevronDownIcon : ChevronRightIcon;
  return (
    <div className="rounded-lg border border-zinc-200 dark:border-zinc-700">
      <div className="flex items-center justify-between gap-2 pr-3">
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
          className="flex min-h-[44px] flex-1 items-center gap-2 px-3 text-left text-sm font-medium lg:min-h-9 text-standard"
        >
          <Chevron className="h-4 w-4 shrink-0" />
          {title}
        </button>
        {action}
      </div>
      {open && <div className="space-y-4 px-3 pb-3 pt-1">{children}</div>}
    </div>
  );
}
