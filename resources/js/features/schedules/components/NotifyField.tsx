import { CheckboxField } from '../../../shared/components/TextField';
import { cn } from '../../../shared/utils/cn';
import { theme } from '../../../shared/theme';
import type { DestinationOption } from '../../../api/generated/models';
import type { NotifyOn } from '../scheduleForm';

interface NotifyFieldProps {
  destinations: DestinationOption[];
  destinationIds: number[];
  notifyOn: NotifyOn;
  onChange: (changes: { destinationIds?: number[]; notifyOn?: NotifyOn }) => void;
}

const NOTIFY_ON: { value: NotifyOn; label: string }[] = [
  { value: 'failures', label: 'When a run does not succeed' },
  { value: 'every_run', label: 'After every run' },
];

export function NotifyField({
  destinations,
  destinationIds,
  notifyOn,
  onChange,
}: NotifyFieldProps) {
  const toggle = (id: number, checked: boolean) =>
    onChange({
      destinationIds: checked
        ? destinations
            .map((destination) => destination.id)
            .filter((did) => did === id || destinationIds.includes(did))
        : destinationIds.filter((did) => did !== id),
    });

  return (
    <fieldset>
      <legend className={theme.forms.label}>Notify</legend>
      {destinations.length === 0 ? (
        <p className={cn('mt-1 text-sm', theme.text.subtle)}>
          No notification destinations exist yet. An administrator can add email addresses and
          webhooks under Admin, Notifications.
        </p>
      ) : (
        <>
          <div className="flex flex-wrap gap-x-4">
            {destinations.map(({ id, name, kind }) => (
              <CheckboxField
                key={id}
                label={`${name} (${kind})`}
                value={destinationIds.includes(id)}
                onChange={(checked) => toggle(id, checked)}
              />
            ))}
          </div>
          {destinationIds.length > 0 && (
            <div className="flex flex-wrap gap-x-4">
              {NOTIFY_ON.map(({ value, label }) => (
                <label
                  key={value}
                  className={cn(
                    'inline-flex min-h-[44px] items-center gap-2 text-sm',
                    theme.text.standard
                  )}
                >
                  <input
                    type="radio"
                    name="schedule-notify-on"
                    checked={notifyOn === value}
                    onChange={() => onChange({ notifyOn: value })}
                  />
                  {label}
                </label>
              ))}
            </div>
          )}
          <p className={cn('mt-1 text-xs', theme.text.subtle)}>
            A notification names the job, the outcome and the step that failed. Command output is
            never sent.
          </p>
        </>
      )}
    </fieldset>
  );
}
