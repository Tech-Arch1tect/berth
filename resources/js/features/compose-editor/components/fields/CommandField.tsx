import { useState } from 'react';
import { cn } from '../../../../shared/utils/cn';
import { theme } from '../../../../shared/theme';
import { quoteArg, splitArgs } from '../../utils/shellWords';
import { StringList } from '../primitives/StringList';

interface CommandFieldProps {
  label: string;
  values: string[] | null;
  onChange: (values: string[] | null) => void;
  disabled?: boolean;
  placeholder: string;
}

export function CommandField({
  label,
  values,
  onChange,
  disabled,
  placeholder,
}: CommandFieldProps) {
  const [line, setLine] = useState('');
  const args = splitArgs(line);
  const replace = () => {
    if (args.length === 0) return;
    onChange(args);
    setLine('');
  };

  return (
    <div className="space-y-2">
      <StringList
        title={label}
        values={values}
        onChange={(next) => onChange(next.length > 0 ? next : null)}
        empty={`No ${label.toLowerCase()} configured (using image default)`}
        addLabel="Add Argument"
        placeholder="argument"
        ordered
        disabled={disabled}
      />
      {values && values.length > 0 && (
        <p className={cn('rounded p-2 font-mono text-xs', theme.surface.muted)}>
          {values.map(quoteArg).join(' ')}
        </p>
      )}
      <div className="flex gap-2">
        <input
          type="text"
          aria-label={`${label} as one line`}
          value={line}
          onChange={(event) => setLine(event.target.value)}
          onKeyDown={(event) => event.key === 'Enter' && replace()}
          disabled={disabled}
          placeholder={placeholder}
          className={cn('min-w-0 flex-1 font-mono', theme.forms.compact.input)}
        />
        <button
          type="button"
          onClick={replace}
          disabled={disabled || args.length === 0}
          className={theme.forms.compact.addButton}
        >
          {values && values.length > 0 ? 'Replace' : 'Set'}
        </button>
      </div>
    </div>
  );
}
