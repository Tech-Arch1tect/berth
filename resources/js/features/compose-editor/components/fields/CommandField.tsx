import { useState } from 'react';
import { cn } from '../../../../shared/utils/cn';
import { theme } from '../../../../shared/theme';
import type { FieldProps } from '../../utils/fields';
import { quoteArg, splitArgs } from '../../utils/shellWords';
import { StringList } from '../primitives/StringList';

interface CommandFieldProps extends FieldProps<string[]> {
  label: string;
  placeholder: string;
}

export function CommandField({ label, value, onChange, placeholder }: CommandFieldProps) {
  const [line, setLine] = useState('');
  const args = splitArgs(line);
  const isSet = Boolean(value?.length);
  const replace = () => {
    if (args.length === 0) return;
    onChange(args);
    setLine('');
  };

  return (
    <div className="space-y-2">
      <StringList
        title={label}
        value={value}
        onChange={onChange}
        empty={`No ${label.toLowerCase()} configured (using image default)`}
        addLabel="Add Argument"
        placeholder="argument"
        ordered
      />
      {isSet && (
        <p className={cn('rounded p-2 font-mono text-xs', theme.surface.muted)}>
          {value?.map(quoteArg).join(' ')}
        </p>
      )}
      <div className="flex gap-2">
        <input
          type="text"
          aria-label={`${label} as one line`}
          value={line}
          onChange={(event) => setLine(event.target.value)}
          onKeyDown={(event) => event.key === 'Enter' && replace()}
          placeholder={placeholder}
          className={cn('min-w-0 flex-1 font-mono', theme.forms.compact.input)}
        />
        <button
          type="button"
          onClick={replace}
          disabled={args.length === 0}
          className={theme.forms.compact.addButton}
        >
          {isSet ? 'Replace' : 'Set'}
        </button>
      </div>
    </div>
  );
}
