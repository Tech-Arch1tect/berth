import { CheckboxField, TextField } from '../../../shared/components/TextField';
import {
  GENERATED_LENGTH_MAX,
  GENERATED_LENGTH_MIN,
  type GenerateSettings,
} from '../generateSettings';

const CHARACTER_SETS: { key: keyof Omit<GenerateSettings, 'length'>; label: string }[] = [
  { key: 'lowercase', label: 'Lowercase letters (a-z)' },
  { key: 'uppercase', label: 'Uppercase letters (A-Z)' },
  { key: 'digits', label: 'Digits (0-9)' },
  { key: 'symbols', label: 'Symbols (!#%&*+-=?@^_~)' },
  { key: 'exclude_ambiguous', label: 'Exclude look-alike characters (0 O o 1 l I)' },
];

interface GenerateSettingsFieldsProps {
  value: GenerateSettings;
  onChange: (settings: GenerateSettings) => void;
}

export function GenerateSettingsFields({ value, onChange }: GenerateSettingsFieldsProps) {
  return (
    <div>
      <TextField
        label="Length"
        type="number"
        min={GENERATED_LENGTH_MIN}
        max={GENERATED_LENGTH_MAX}
        value={Number.isNaN(value.length) ? '' : String(value.length)}
        onChange={(length) => onChange({ ...value, length: length === '' ? NaN : Number(length) })}
      />
      {CHARACTER_SETS.map(({ key, label }) => (
        <CheckboxField
          key={key}
          label={label}
          value={value[key]}
          onChange={(checked) => onChange({ ...value, [key]: checked })}
        />
      ))}
    </div>
  );
}
