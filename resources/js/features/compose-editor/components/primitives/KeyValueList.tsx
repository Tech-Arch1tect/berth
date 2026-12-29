import { useState } from 'react';
import { EyeIcon, EyeSlashIcon } from '@heroicons/react/24/outline';
import { cn } from '../../../../shared/utils/cn';
import { theme } from '../../../../shared/theme';
import { changedEntries } from '../../utils/entryChanges';
import { AddButton, FieldSection, RemoveButton } from './FieldSection';

const SECRET_NAME = /password|secret|token|api[_-]?key|private[_-]?key|auth|credential/i;

interface Row {
  id: number;
  name: string;
  value: string;
  masked?: boolean;
}

interface KeyValueListProps {
  title: string;
  values: Record<string, string> | undefined;
  onChange: (values: Record<string, string>) => void;
  empty: string;
  namePlaceholder?: string;
  maskSecrets?: boolean;
  hint?: string;
  nested?: boolean;
  disabled?: boolean;
}

let nextRowId = 0;
const newRow = (name = '', value = ''): Row => ({ id: nextRowId++, name, value });
const toRows = (values: Record<string, string>) =>
  Object.entries(values).map(([name, value]) => newRow(name, value));
const toValues = (rows: Row[]) =>
  Object.fromEntries(
    [...rows]
      .reverse()
      .filter((row) => row.name)
      .map((row) => [row.name, row.value])
  );
const isSame = (a: Record<string, string>, b: Record<string, string>) =>
  Object.keys(changedEntries(a, b)).length === 0;

export function KeyValueList({
  title,
  values = {},
  onChange,
  empty,
  namePlaceholder = 'key',
  maskSecrets = false,
  hint,
  nested,
  disabled,
}: KeyValueListProps) {
  const [rows, setRows] = useState(() => toRows(values));
  const { '': _unnamed, ...named } = values;
  if (!isSame(named, toValues(rows))) setRows(toRows(named));

  const update = (next: Row[]) => {
    setRows(next);
    const nextValues = toValues(next);
    if (!isSame(named, nextValues)) onChange(nextValues);
  };
  const change = (id: number, changes: Partial<Row>) =>
    update(rows.map((row) => (row.id === id ? { ...row, ...changes } : row)));
  const isMasked = (row: Row) => maskSecrets && (row.masked ?? SECRET_NAME.test(row.name));

  return (
    <FieldSection
      title={title}
      nested={nested}
      hint={hint}
      empty={rows.length === 0 && empty}
      action={<AddButton onClick={() => setRows([...rows, newRow()])} disabled={disabled} />}
    >
      {rows.map((row, index) => {
        const masked = isMasked(row);
        const label = row.name || 'unnamed row';
        const taken = row.name && rows.findIndex((other) => other.name === row.name) < index;
        return (
          <div key={row.id}>
            <div className="flex items-center gap-2">
              <input
                type="text"
                aria-label={`Name of ${label}`}
                aria-invalid={taken ? true : undefined}
                value={row.name}
                onChange={(event) =>
                  change(row.id, { name: event.target.value, masked: masked || undefined })
                }
                disabled={disabled}
                placeholder={namePlaceholder}
                className={cn(theme.forms.compact.input, 'w-1/3 min-w-0 font-mono')}
              />
              <span className={theme.text.muted}>=</span>
              <div className="relative min-w-0 flex-1">
                <input
                  type={masked ? 'password' : 'text'}
                  autoComplete="off"
                  aria-label={`Value of ${label}`}
                  value={row.value}
                  onChange={(event) => change(row.id, { value: event.target.value })}
                  disabled={disabled}
                  placeholder="value"
                  className={cn(
                    theme.forms.compact.input,
                    'w-full font-mono',
                    maskSecrets && 'pr-8'
                  )}
                />
                {maskSecrets && (
                  <button
                    type="button"
                    onClick={() => change(row.id, { masked: !masked })}
                    title={masked ? 'Show value' : 'Hide value'}
                    className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded p-1 text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-300"
                  >
                    {masked ? (
                      <EyeIcon className="h-4 w-4" />
                    ) : (
                      <EyeSlashIcon className="h-4 w-4" />
                    )}
                  </button>
                )}
              </div>
              <RemoveButton
                label={`Remove ${label}`}
                onClick={() => update(rows.filter((other) => other.id !== row.id))}
                disabled={disabled}
              />
            </div>
            {taken && (
              <p className={cn('mt-1 text-sm', theme.text.danger)}>
                {row.name} is already used above, so this row will not be saved.
              </p>
            )}
          </div>
        );
      })}
    </FieldSection>
  );
}
