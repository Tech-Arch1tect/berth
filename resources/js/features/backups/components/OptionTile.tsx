import type { InputHTMLAttributes, ReactNode } from 'react';
import { cn } from '../../../shared/utils/cn';

interface OptionTileProps extends InputHTMLAttributes<HTMLInputElement> {
  type: 'radio' | 'checkbox';
  label: string;
  children?: ReactNode;
}

export function OptionTile({ label, title, children, ...input }: OptionTileProps) {
  return (
    <label
      title={title}
      className={cn(
        'flex min-h-11 gap-3 rounded-lg border p-3',
        input.disabled ? 'cursor-not-allowed opacity-60' : 'cursor-pointer',
        input.checked
          ? 'border-teal-500 ring-1 ring-teal-500'
          : 'border-zinc-200 dark:border-zinc-700'
      )}
    >
      <input {...input} className="mt-1 shrink-0 form-checkbox" />
      <span className="min-w-0">
        <span className="block text-sm font-medium text-strong">{label}</span>
        <span className="block break-words text-xs text-muted">{children}</span>
      </span>
    </label>
  );
}
