import { cn } from '../../../shared/utils/cn';
import { theme } from '../../../shared/theme';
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
  settings: GenerateSettings;
  onChange: (settings: GenerateSettings) => void;
}

export function GenerateSettingsFields({ settings, onChange }: GenerateSettingsFieldsProps) {
  return (
    <div className="space-y-3">
      <div>
        <label htmlFor="secret-length" className={theme.forms.label}>
          Length
        </label>
        <input
          id="secret-length"
          type="number"
          min={GENERATED_LENGTH_MIN}
          max={GENERATED_LENGTH_MAX}
          value={Number.isNaN(settings.length) ? '' : settings.length}
          onChange={(e) => onChange({ ...settings, length: e.target.valueAsNumber })}
          className={cn('w-32', theme.forms.input)}
        />
      </div>
      <div className="space-y-2">
        {CHARACTER_SETS.map(({ key, label }) => (
          <label key={key} className="flex cursor-pointer items-center gap-3">
            <input
              type="checkbox"
              checked={settings[key]}
              onChange={(e) => onChange({ ...settings, [key]: e.target.checked })}
              className={theme.forms.checkbox}
            />
            <span className={cn('text-sm', theme.text.strong)}>{label}</span>
          </label>
        ))}
      </div>
    </div>
  );
}
