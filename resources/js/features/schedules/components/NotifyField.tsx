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
          <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1">
            {destinations.map((destination) => (
              <label
                key={destination.id}
                className={cn('inline-flex items-center gap-2 text-sm', theme.text.standard)}
              >
                <input
                  type="checkbox"
                  checked={destinationIds.includes(destination.id)}
                  onChange={(e) => toggle(destination.id, e.target.checked)}
                />
                {destination.name}
                <span className={cn('text-xs', theme.text.subtle)}>
                  {destination.kind === 'webhook' ? 'webhook' : 'email'}
                </span>
              </label>
            ))}
          </div>
          {destinationIds.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1">
              <label className={cn('inline-flex items-center gap-2 text-sm', theme.text.standard)}>
                <input
                  type="radio"
                  name="schedule-notify-on"
                  checked={notifyOn === 'failures'}
                  onChange={() => onChange({ notifyOn: 'failures' })}
                />
                When a run does not succeed
              </label>
              <label className={cn('inline-flex items-center gap-2 text-sm', theme.text.standard)}>
                <input
                  type="radio"
                  name="schedule-notify-on"
                  checked={notifyOn === 'every_run'}
                  onChange={() => onChange({ notifyOn: 'every_run' })}
                />
                After every run
              </label>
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
