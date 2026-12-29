import { useId, type InputHTMLAttributes } from 'react';
import { cn } from '../utils/cn';
import { theme } from '../theme';

interface TextFieldProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'onChange'> {
  label: string;
  value: string;
  onChange: (value: string) => void;
  error?: string;
  hint?: string;
  mono?: boolean;
}

export function TextField({ label, onChange, error, hint, mono, ...input }: TextFieldProps) {
  const id = useId();
  const noteId = `${id}-note`;
  const note = error ?? hint;
  return (
    <div>
      <label htmlFor={id} className={theme.forms.label}>
        {label}
      </label>
      <input
        type="text"
        {...input}
        id={id}
        onChange={(event) => onChange(event.target.value)}
        aria-invalid={error ? true : undefined}
        aria-describedby={note ? noteId : undefined}
        className={cn('mt-1', mono && 'font-mono text-sm', theme.forms.input)}
      />
      {note && (
        <p
          id={noteId}
          className={cn(
            'mt-1',
            error ? 'text-sm' : 'text-xs',
            theme.text[error ? 'danger' : 'subtle']
          )}
        >
          {note}
        </p>
      )}
    </div>
  );
}
