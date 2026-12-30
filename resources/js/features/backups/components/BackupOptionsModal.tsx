import { useState } from 'react';
import { FormModal } from '../../../shared/components/FormModal';
import { TextField } from '../../../shared/components/TextField';
import { theme } from '../../../shared/theme';
import { BACKUP_LABEL_MAX_LENGTH, isValidBackupLabel, type StopMode } from '../utils';
import { OptionTile } from './OptionTile';

interface BackupOptionsModalProps {
  stackname: string;
  pending: boolean;
  error: string | null;
  onClose: () => void;
  onConfirm: (stopMode: StopMode, label: string) => void;
  canStopStack: boolean;
}

const CHOICES: { value: StopMode; label: string; description: string }[] = [
  {
    value: '',
    label: 'Keep the stack running',
    description:
      'Files are copied while the stack runs. Applications writing during the backup (databases in particular) may leave an inconsistent copy.',
  },
  {
    value: 'stop',
    label: 'Stop the stack first',
    description:
      'Runs "docker compose stop" before the backup and "docker compose start" after. The stack is offline for the duration of the backup.',
  },
  {
    value: 'pause',
    label: 'Pause the stack first',
    description:
      'Runs "docker compose pause" before the backup and "docker compose unpause" after. Processes are frozen but not stopped while files are copied.',
  },
];

export function BackupOptionsModal({
  stackname,
  pending,
  error,
  onClose,
  onConfirm,
  canStopStack,
}: BackupOptionsModalProps) {
  const [stopMode, setStopMode] = useState<StopMode>('');
  const [label, setLabel] = useState('');
  const valid = isValidBackupLabel(label);

  return (
    <FormModal
      isOpen
      title={`Back up ${stackname}`}
      intro="The stack directory, bind mounts and volumes are backed up incrementally."
      onClose={onClose}
      onSubmit={() => onConfirm(canStopStack ? stopMode : '', label)}
      pending={pending}
      pendingLabel="Starting…"
      invalid={!valid}
      error={error}
      submitLabel="Back up"
    >
      <TextField
        label="Description (optional)"
        value={label}
        onChange={setLabel}
        maxLength={BACKUP_LABEL_MAX_LENGTH}
        placeholder="e.g. pre upgrade to v1.2.3"
        hint="Shown next to the backup in the list."
        error={
          valid
            ? undefined
            : "Letters, numbers, spaces and . _ - + ( ) / : ' only, starting with a letter or number."
        }
      />
      <fieldset className="space-y-2">
        <legend className={theme.forms.label}>While the backup runs</legend>
        {CHOICES.map((choice) => {
          const unavailable = choice.value !== '' && !canStopStack;
          return (
            <OptionTile
              key={choice.value}
              type="radio"
              name="backup-stop-mode"
              label={choice.label}
              checked={stopMode === choice.value}
              disabled={unavailable}
              onChange={() => setStopMode(choice.value)}
            >
              {unavailable
                ? 'Needs the stacks.manage permission on this stack.'
                : choice.description}
            </OptionTile>
          );
        })}
      </fieldset>
    </FormModal>
  );
}
