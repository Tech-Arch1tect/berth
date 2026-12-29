import { useState } from 'react';
import { SelectField, TextField } from '../../../../shared/components/TextField';
import { cn } from '../../../../shared/utils/cn';
import { theme } from '../../../../shared/theme';
import { hasEnvVars } from '../../utils/composeNormaliser';

interface InputProps<T> {
  label: string;
  value: T | undefined;
  onChange: (value: T | undefined) => void;
  hint?: string;
  labelClassName?: string;
  placeholder?: string;
  disabled?: boolean;
}

export function TextInput({
  value,
  onChange,
  mono,
  ...input
}: InputProps<string> & { mono?: boolean; list?: string }) {
  return (
    <TextField
      {...input}
      compact
      mono={mono || hasEnvVars(value)}
      value={value ?? ''}
      onChange={(next) => onChange(next || undefined)}
    />
  );
}

export function NumberInput({
  value,
  onChange,
  ...input
}: InputProps<number> & { max?: number; step?: number }) {
  return (
    <TextField
      min={0}
      {...input}
      compact
      type="number"
      value={value === undefined ? '' : String(value)}
      onChange={(next) => onChange(next === '' ? undefined : Number(next))}
    />
  );
}

export function SelectInput({
  value,
  onChange,
  options,
  ...select
}: InputProps<string> & { options: Record<string, string> }) {
  const shown = value && !(value in options) ? { ...options, [value]: value } : options;
  return (
    <SelectField
      {...select}
      compact
      value={value ?? ''}
      onChange={(next) => onChange(next || undefined)}
    >
      {Object.entries(shown).map(([option, label]) => (
        <option key={option} value={option}>
          {label}
        </option>
      ))}
    </SelectField>
  );
}

interface UnitInputProps extends Omit<InputProps<string>, 'hint' | 'labelClassName'> {
  units: Record<string, string>;
  defaultUnit: string;
  toUnit: (written: string) => string;
}

function UnitInput({ units, defaultUnit, toUnit, ...input }: UnitInputProps) {
  const { label, value, onChange, disabled } = input;
  const [emptyUnit, setEmptyUnit] = useState(defaultUnit);
  const [, amount, written] = value?.match(/^(\d*\.?\d+)([a-zµ]*)$/i) ?? [];
  const unit = amount === undefined ? emptyUnit : toUnit(written);

  if (value && !(unit in units && amount !== undefined)) return <TextInput {...input} mono />;

  return (
    <div className="flex items-end gap-1">
      <div className="min-w-0 flex-1">
        <TextField
          label={label}
          compact
          type="number"
          min={0}
          step="any"
          placeholder={input.placeholder}
          disabled={disabled}
          value={amount ?? ''}
          onChange={(next) => {
            setEmptyUnit(unit);
            onChange(next === '' ? undefined : `${next}${unit}`);
          }}
        />
      </div>
      <select
        aria-label={`${label} unit`}
        value={unit}
        disabled={disabled}
        onChange={(event) => {
          setEmptyUnit(event.target.value);
          if (amount !== undefined) onChange(`${amount}${event.target.value}`);
        }}
        className={cn('shrink-0', theme.forms.compact.input)}
      >
        {Object.entries(units).map(([option, text]) => (
          <option key={option} value={option}>
            {text}
          </option>
        ))}
      </select>
    </div>
  );
}

type AmountProps = Omit<UnitInputProps, 'units' | 'defaultUnit' | 'toUnit'>;

const DURATION_UNITS = { us: 'µs', ms: 'ms', s: 'sec', m: 'min', h: 'hr' };
const MEMORY_UNITS = { b: 'B', k: 'KB', m: 'MB', g: 'GB' };

export function DurationInput(props: AmountProps) {
  return (
    <UnitInput
      placeholder="0"
      {...props}
      units={DURATION_UNITS}
      defaultUnit="s"
      toUnit={(written) => (written === 'µs' ? 'us' : written)}
    />
  );
}

export function MemoryInput(props: AmountProps) {
  return (
    <UnitInput
      {...props}
      units={MEMORY_UNITS}
      defaultUnit="m"
      toUnit={(written) => written.toLowerCase().replace(/^([kmg])b$/, '$1') || 'b'}
    />
  );
}
