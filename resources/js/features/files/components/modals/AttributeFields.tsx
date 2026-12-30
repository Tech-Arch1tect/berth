import { useState } from 'react';
import { ChevronDownIcon, ChevronRightIcon } from '@heroicons/react/24/outline';
import { TextField } from '../../../../shared/components/TextField';
import { cn } from '../../../../shared/utils/cn';
import { theme } from '../../../../shared/theme';
import type { FileAttributes } from '../../types';
import { modeProblem } from '../../utils/permissions';

interface AttributeFieldsProps {
  value: FileAttributes;
  onChange: (change: FileAttributes) => void;
  hint?: string;
}

export function AttributeFields({ value, onChange, hint = '' }: AttributeFieldsProps) {
  const [open, setOpen] = useState(false);
  const Chevron = open ? ChevronDownIcon : ChevronRightIcon;
  return (
    <div className="border-t border-zinc-200 pt-2 dark:border-zinc-800">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className={cn('flex min-h-[44px] items-center gap-2 text-sm', theme.text.info)}
      >
        <Chevron className="h-4 w-4" />
        Permissions and owner
      </button>
      {open && (
        <div className={cn(theme.surface.muted, 'space-y-4 rounded-md p-4')}>
          <TextField
            label="Permissions"
            mono
            maxLength={3}
            value={value.mode ?? ''}
            onChange={(mode) => onChange({ mode })}
            error={modeProblem(value.mode)}
            hint="Three digits, for example 644 or 755"
          />
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <TextField
              label="Owner ID"
              type="number"
              min={0}
              value={value.owner_id ?? ''}
              onChange={(owner_id) => onChange({ owner_id })}
            />
            <TextField
              label="Group ID"
              type="number"
              min={0}
              value={value.group_id ?? ''}
              onChange={(group_id) => onChange({ group_id })}
            />
          </div>
          <p className={cn('text-xs', theme.text.subtle)}>
            Empty fields use the server defaults. {hint}
          </p>
        </div>
      )}
    </div>
  );
}
