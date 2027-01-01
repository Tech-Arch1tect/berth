import { theme } from '../../../../shared/theme';
import type { FieldProps } from '../../utils/fields';
import { KeyValueList } from '../primitives/KeyValueList';
import { SelectInput, TextInput } from '../primitives/inputs';

const headingLabel = `mb-2 block ${theme.forms.compact.heading}`;

const RESTART_POLICIES: Record<string, { label: string; hint: string }> = {
  '': { label: 'Not set', hint: 'Uses Docker default (no)' },
  no: { label: 'No', hint: 'Never restart the container' },
  always: { label: 'Always', hint: 'Always restart, including on daemon startup' },
  'on-failure': {
    label: 'On Failure',
    hint: 'Restart only if the container exits with a non-zero code',
  },
  'unless-stopped': {
    label: 'Unless Stopped',
    hint: 'Like always, but not if manually stopped before daemon restart',
  },
};
const RESTART_OPTIONS = Object.fromEntries(
  Object.entries(RESTART_POLICIES).map(([policy, { label }]) => [policy, label])
);

export function ImageField(field: FieldProps<string>) {
  return (
    <TextInput
      label="Image"
      labelClassName={headingLabel}
      {...field}
      placeholder="nginx:latest"
      mono
    />
  );
}

export function RestartField(field: FieldProps<string>) {
  return (
    <SelectInput
      label="Restart Policy"
      labelClassName={headingLabel}
      {...field}
      options={RESTART_OPTIONS}
      hint={RESTART_POLICIES[field.value ?? '']?.hint}
    />
  );
}

export function EnvironmentField(field: FieldProps<Record<string, string>>) {
  return (
    <KeyValueList
      title="Environment Variables"
      {...field}
      empty="No environment variables defined"
      namePlaceholder="KEY"
      maskSecrets
      hint="Secret-like variables (password, token, key) are automatically masked."
    />
  );
}
