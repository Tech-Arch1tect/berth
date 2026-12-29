import {
  useId,
  type InputHTMLAttributes,
  type ReactNode,
  type TextareaHTMLAttributes,
} from 'react';
import { cn } from '../utils/cn';
import { theme } from '../theme';

interface FieldProps {
  label: string;
  error?: string;
  hint?: string;
}

interface ControlProps {
  id: string;
  'aria-invalid'?: true;
  'aria-describedby'?: string;
}

function Field({
  label,
  error,
  hint,
  children,
}: FieldProps & { children: (control: ControlProps) => ReactNode }) {
  const id = useId();
  const noteId = `${id}-note`;
  const note = error ?? hint;
  return (
    <div>
      <label htmlFor={id} className={theme.forms.label}>
        {label}
      </label>
      {children({
        id,
        'aria-invalid': error ? true : undefined,
        'aria-describedby': note ? noteId : undefined,
      })}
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

interface TextValue {
  value: string;
  onChange: (value: string) => void;
}

type TextFieldProps = FieldProps &
  TextValue & { mono?: boolean } & Omit<InputHTMLAttributes<HTMLInputElement>, keyof TextValue>;

export function TextField({ label, error, hint, mono, onChange, ...input }: TextFieldProps) {
  return (
    <Field label={label} error={error} hint={hint}>
      {(control) => (
        <input
          type="text"
          {...input}
          {...control}
          onChange={(event) => onChange(event.target.value)}
          className={cn('mt-1', mono && 'font-mono text-sm', theme.forms.input)}
        />
      )}
    </Field>
  );
}

type TextAreaFieldProps = FieldProps &
  TextValue &
  Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, keyof TextValue>;

export function TextAreaField({ label, error, hint, onChange, ...textarea }: TextAreaFieldProps) {
  return (
    <Field label={label} error={error} hint={hint}>
      {(control) => (
        <textarea
          rows={3}
          {...textarea}
          {...control}
          onChange={(event) => onChange(event.target.value)}
          className={cn('mt-1', theme.forms.textarea)}
        />
      )}
    </Field>
  );
}
