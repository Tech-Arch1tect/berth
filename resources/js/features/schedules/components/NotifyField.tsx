import { CheckboxField, RadioField } from '../../../shared/components/TextField';
import type { DestinationOption } from '../../../api/generated/models';
import type { NotifyOn } from '../scheduleForm';

interface NotifyFieldProps {
  destinations: DestinationOption[];
  destinationIds: number[];
  notifyOn: NotifyOn;
  onChange: (changes: { destinationIds?: number[]; notifyOn?: NotifyOn }) => void;
}

const NOTIFY_ON: [NotifyOn, string][] = [
  ['failures', 'When a run does not succeed'],
  ['every_run', 'After every run'],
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
      <legend className="form-label">Notify</legend>
      {destinations.length === 0 ? (
        <p className="mt-1 text-sm text-subtle">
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
            <RadioField
              label="When to notify"
              labelClassName="sr-only"
              options={NOTIFY_ON}
              value={notifyOn}
              onChange={(value) => onChange({ notifyOn: value })}
            />
          )}
          <p className="mt-1 text-xs text-subtle">
            A notification names the job, the outcome and the step that failed. Command output is
            never sent.
          </p>
        </>
      )}
    </fieldset>
  );
}
