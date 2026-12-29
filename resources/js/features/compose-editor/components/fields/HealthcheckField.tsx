import { cn } from '../../../../shared/utils/cn';
import { theme } from '../../../../shared/theme';
import { HealthcheckChange } from '../../types';
import { quoteArg } from '../../utils/shellWords';
import { ClearButton, FieldSection } from '../primitives/FieldSection';
import { NumberInput, TextInput } from '../primitives/inputs';

interface HealthcheckFieldProps {
  healthcheck: HealthcheckChange | null;
  onChange: (healthcheck: HealthcheckChange | null) => void;
  disabled?: boolean;
}

const DEFAULT_HEALTHCHECK: HealthcheckChange = {
  interval: '30s',
  timeout: '10s',
  retries: 3,
  start_period: '0s',
};

function shownTest([kind, ...args]: string[] = []) {
  if (kind === 'CMD-SHELL') return args.join(' ');
  if (kind === 'CMD') return args.map(quoteArg).join(' ');
  return kind;
}

export function HealthcheckField({ healthcheck, onChange, disabled }: HealthcheckFieldProps) {
  const update = (updates: Partial<HealthcheckChange>) => onChange({ ...healthcheck, ...updates });
  const mode = healthcheck === null ? 'inherit' : healthcheck.disable ? 'disabled' : 'enabled';

  const changeMode = (next: string) => {
    if (next === 'inherit') onChange(null);
    else if (next === 'disabled') update({ disable: true });
    else onChange({ ...DEFAULT_HEALTHCHECK, ...healthcheck, disable: undefined });
  };

  return (
    <FieldSection
      title="Healthcheck"
      empty={
        mode === 'inherit'
          ? 'Using healthcheck from image (if any)'
          : mode === 'disabled' && 'Healthcheck is disabled'
      }
      action={
        <div className="flex items-center gap-2">
          {healthcheck && (
            <ClearButton label="Clear" onClick={() => onChange(null)} disabled={disabled} />
          )}
          <select
            aria-label="Healthcheck mode"
            value={mode}
            onChange={(event) => changeMode(event.target.value)}
            disabled={disabled}
            className={theme.forms.compact.selectSmall}
          >
            <option value="inherit">Inherit from image</option>
            <option value="enabled">Enabled</option>
            <option value="disabled">Disabled</option>
          </select>
        </div>
      }
    >
      {mode === 'enabled' && healthcheck && (
        <div className={cn('space-y-3 rounded-lg p-3', theme.surface.subtle)}>
          <TextInput
            label="Test Command (shell syntax)"
            value={shownTest(healthcheck.test)}
            onChange={(test) => update({ test: test?.trim() ? ['CMD-SHELL', test] : undefined })}
            placeholder="curl -f http://localhost/health || exit 1"
            mono
            disabled={disabled}
          />
          <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
            <TextInput
              label="Interval"
              value={healthcheck.interval}
              onChange={(interval) => update({ interval })}
              placeholder="30s"
              disabled={disabled}
            />
            <TextInput
              label="Timeout"
              value={healthcheck.timeout}
              onChange={(timeout) => update({ timeout })}
              placeholder="10s"
              disabled={disabled}
            />
            <NumberInput
              label="Retries"
              value={healthcheck.retries}
              onChange={(retries) => update({ retries })}
              placeholder="3"
              disabled={disabled}
            />
            <TextInput
              label="Start Period"
              value={healthcheck.start_period}
              onChange={(start_period) => update({ start_period })}
              placeholder="0s"
              disabled={disabled}
            />
          </div>
        </div>
      )}
    </FieldSection>
  );
}
