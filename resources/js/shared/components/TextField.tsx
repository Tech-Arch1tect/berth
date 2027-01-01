import {
  useId,
  type InputHTMLAttributes,
  type ReactNode,
  type TextareaHTMLAttributes,
} from 'react';
import { cn } from '../utils/cn';

interface FieldProps {
  label: string;
  error?: string;
  hint?: string;
  compact?: boolean;
  labelClassName?: string;
}

interface ControlProps {
  id: string;
  'aria-invalid'?: true;
  'aria-describedby'?: string;
}

function Note({ id, error, hint }: { id: string; error?: string; hint?: string }) {
  return (
    <p id={id} className={cn('mt-1', error ? 'text-sm text-danger' : 'text-xs text-subtle')}>
      {error ?? hint}
    </p>
  );
}

function Field({
  label,
  error,
  hint,
  compact,
  labelClassName = compact ? 'compact-label' : 'form-label',
  children,
}: FieldProps & { children: (control: ControlProps) => ReactNode }) {
  const id = useId();
  const noteId = `${id}-note`;
  const note = error ?? hint;
  return (
    <div>
      <label htmlFor={id} className={labelClassName}>
        {label}
      </label>
      {children({
        id,
        'aria-invalid': error ? true : undefined,
        'aria-describedby': note ? noteId : undefined,
      })}
      {note && <Note id={noteId} error={error} hint={hint} />}
    </div>
  );
}

interface TextValue {
  value: string;
  onChange: (value: string) => void;
}

type TextFieldProps = FieldProps &
  TextValue & { mono?: boolean } & Omit<InputHTMLAttributes<HTMLInputElement>, keyof TextValue>;

export function TextField({
  label,
  error,
  hint,
  compact,
  labelClassName,
  mono,
  onChange,
  ...input
}: TextFieldProps) {
  const className = compact
    ? cn('w-full', mono && 'font-mono', 'compact-input')
    : cn('mt-1', mono && 'font-mono text-sm', 'form-input');
  return (
    <Field {...{ label, error, hint, compact, labelClassName }}>
      {(control) => (
        <input
          type="text"
          {...input}
          {...control}
          onChange={(event) => onChange(event.target.value)}
          className={className}
        />
      )}
    </Field>
  );
}

type TextAreaFieldProps = FieldProps &
  TextValue & { mono?: boolean } & Omit<
    TextareaHTMLAttributes<HTMLTextAreaElement>,
    keyof TextValue
  >;

export function TextAreaField({
  label,
  error,
  hint,
  mono,
  onChange,
  ...textarea
}: TextAreaFieldProps) {
  return (
    <Field label={label} error={error} hint={hint}>
      {(control) => (
        <textarea
          rows={3}
          {...textarea}
          {...control}
          onChange={(event) => onChange(event.target.value)}
          className={cn('mt-1 disabled:opacity-50', mono && 'font-mono', 'form-textarea')}
        />
      )}
    </Field>
  );
}

interface SelectFieldProps extends FieldProps {
  value: string | number;
  onChange: (value: string) => void;
  disabled?: boolean;
  children: ReactNode;
}

export function SelectField({
  label,
  error,
  hint,
  compact,
  labelClassName,
  onChange,
  children,
  ...select
}: SelectFieldProps) {
  return (
    <Field {...{ label, error, hint, compact, labelClassName }}>
      {(control) => (
        <select
          {...select}
          {...control}
          onChange={(event) => onChange(event.target.value)}
          className={compact ? 'compact-select' : 'mt-1 form-select'}
        >
          {children}
        </select>
      )}
    </Field>
  );
}

interface RadioFieldProps<Value extends string> {
  label: string;
  labelClassName?: string;
  options: readonly (readonly [Value, string])[];
  value: Value;
  onChange: (value: Value) => void;
}

export function RadioField<Value extends string>({
  label,
  labelClassName = 'form-label',
  options,
  value,
  onChange,
}: RadioFieldProps<Value>) {
  const name = useId();
  return (
    <fieldset>
      <legend className={labelClassName}>{label}</legend>
      <div className="flex flex-wrap gap-x-4">
        {options.map(([option, text]) => (
          <label
            key={option}
            className="flex min-h-[44px] items-center gap-2 text-sm text-standard"
          >
            <input
              type="radio"
              name={name}
              checked={value === option}
              onChange={() => onChange(option)}
              className="form-checkbox"
            />
            {text}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

interface CheckboxFieldProps extends FieldProps {
  value: boolean;
  onChange: (value: boolean) => void;
  disabled?: boolean;
}

export function CheckboxField({
  label,
  error,
  hint,
  value,
  onChange,
  disabled,
}: CheckboxFieldProps) {
  const noteId = useId();
  const noted = Boolean(error ?? hint);
  return (
    <div>
      <label className="flex min-h-[44px] items-center gap-2 text-sm text-standard">
        <input
          type="checkbox"
          checked={value}
          disabled={disabled}
          aria-describedby={noted ? noteId : undefined}
          onChange={(event) => onChange(event.target.checked)}
          className="form-checkbox"
        />
        {label}
      </label>
      {noted && <Note id={noteId} error={error} hint={hint} />}
    </div>
  );
}
