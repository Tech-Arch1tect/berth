import { theme } from '../../../../shared/theme';
import { SelectInput } from '../primitives/inputs';

interface RestartFieldProps {
  restart: string | undefined;
  onChange: (restart: string) => void;
  disabled?: boolean;
}

const POLICIES = {
  '': 'Not set',
  no: 'No',
  always: 'Always',
  'on-failure': 'On Failure',
  'unless-stopped': 'Unless Stopped',
};

const DESCRIPTIONS: Record<string, string> = {
  '': 'Uses Docker default (no)',
  no: 'Never restart the container',
  always: 'Always restart, including on daemon startup',
  'on-failure': 'Restart only if the container exits with a non-zero code',
  'unless-stopped': 'Like always, but not if manually stopped before daemon restart',
};

export function RestartField({ restart = '', onChange, disabled }: RestartFieldProps) {
  const options = restart in POLICIES ? POLICIES : { ...POLICIES, [restart]: restart };
  return (
    <SelectInput
      label="Restart Policy"
      labelClassName={`mb-2 block ${theme.forms.compact.heading}`}
      value={restart}
      onChange={(next = '') => onChange(next)}
      options={options}
      hint={DESCRIPTIONS[restart]}
      disabled={disabled}
    />
  );
}
