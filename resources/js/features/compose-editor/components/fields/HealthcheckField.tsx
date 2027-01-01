import { cn } from '../../../../shared/utils/cn';
import { theme } from '../../../../shared/theme';
import type { HealthcheckConfig } from '../../types';
import { fieldsOf, type FieldProps } from '../../utils/fields';
import { quoteArg } from '../../utils/shellWords';
import { ClearButton, FieldSection } from '../primitives/FieldSection';
import { DurationInput, NumberInput, TextInput } from '../primitives/inputs';

const DEFAULT_HEALTHCHECK: HealthcheckConfig = {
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

export function HealthcheckField({ value: healthcheck, onChange }: FieldProps<HealthcheckConfig>) {
  const update = (changes: HealthcheckConfig) => onChange({ ...healthcheck, ...changes });
  const field = fieldsOf(healthcheck, update);
  const mode = !healthcheck ? 'inherit' : healthcheck.disable ? 'disabled' : 'enabled';

  const changeMode = (next: string) => {
    if (next === 'inherit') onChange(undefined);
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
          {healthcheck && <ClearButton label="Clear" onClick={() => onChange(undefined)} />}
          <select
            aria-label="Healthcheck mode"
            value={mode}
            onChange={(event) => changeMode(event.target.value)}
            className={theme.forms.compact.selectSmall}
          >
            <option value="inherit">Inherit from image</option>
            <option value="enabled">Enabled</option>
            <option value="disabled">Disabled</option>
          </select>
        </div>
      }
    >
      {mode === 'enabled' && (
        <div className={cn('space-y-3 rounded-lg p-3', theme.surface.subtle)}>
          <TextInput
            label="Test Command (shell syntax)"
            value={shownTest(healthcheck?.test)}
            onChange={(test) => update({ test: test?.trim() ? ['CMD-SHELL', test] : undefined })}
            placeholder="curl -f http://localhost/health || exit 1"
            mono
          />
          <div className="grid grid-cols-2 gap-2 lg:grid-cols-3">
            <DurationInput label="Interval" {...field('interval')} placeholder="30" />
            <DurationInput label="Timeout" {...field('timeout')} placeholder="30" />
            <NumberInput label="Retries" {...field('retries')} placeholder="3" />
            <DurationInput label="Start Period" {...field('start_period')} />
            <DurationInput label="Start Interval" {...field('start_interval')} placeholder="5" />
          </div>
          <p className={cn('text-xs', theme.text.subtle)}>
            Start Interval is the time between checks during the start period. It needs Docker 25 or
            newer.
          </p>
        </div>
      )}
    </FieldSection>
  );
}
