import { useState } from 'react';
import type { Component, Run } from '../../../api/generated/models';
import { Banner } from '../../../shared/components/Banner';
import { FormModal } from '../../../shared/components/FormModal';
import { theme } from '../../../shared/theme';
import { cn } from '../../../shared/utils/cn';
import { formatDate } from '../../../shared/utils/formatters';
import { describeComponent, restorableComponents, restoreDenialReason } from '../utils';
import { OptionTile } from './OptionTile';

interface RestoreBackupModalProps {
  run: Run;
  stackname: string;
  pending: boolean;
  error: string | null;
  onClose: () => void;
  onConfirm: (componentIds: string[], keepExtraFiles: boolean, sparse: boolean) => void;
  canStopStack: boolean;
  canWriteFiles: boolean;
  canManageSecrets: boolean;
}

export function RestoreBackupModal({
  run,
  stackname,
  pending,
  error,
  onClose,
  onConfirm,
  canStopStack,
  canWriteFiles,
  canManageSecrets,
}: RestoreBackupModalProps) {
  const denial = (component: Component) =>
    restoreDenialReason(component, { canWriteFiles, canManageSecrets });
  const allowed = restorableComponents(run).filter((component) => !denial(component));
  const [left, setLeft] = useState<string[]>([]);
  const [keepExtraFiles, setKeepExtraFiles] = useState(false);
  const [sparse, setSparse] = useState(true);
  const chosen = allowed.filter(({ id }) => !left.includes(id)).map(({ id }) => id);
  const date = formatDate(run.started_at);

  return (
    <FormModal
      isOpen
      title={`Restore backup into ${stackname}`}
      onClose={onClose}
      onSubmit={() => onConfirm(chosen, keepExtraFiles, sparse)}
      pending={pending}
      pendingLabel="Starting…"
      invalid={chosen.length === 0}
      error={error}
      submitTone="danger"
      submitLabel={`Restore ${chosen.length} ${chosen.length === 1 ? 'component' : 'components'}`}
    >
      <Banner tone="danger">
        {`This overwrites the selected data of ${stackname} with its state from ${date}. `}
        {canStopStack
          ? 'The stack is stopped for the restore and started again afterwards.'
          : 'Stopping the stack needs the stacks.manage permission, so the restore is refused while any of its containers run.'}
      </Banner>
      <fieldset className="space-y-2">
        <legend className={theme.forms.label}>What to restore</legend>
        {run.components.map((component) => {
          const { id, snapshot_id: snapshot } = component;
          const { label, detail } = describeComponent(component);
          const reason = denial(component);
          if (!snapshot) {
            return (
              <p
                key={id}
                className={cn(
                  'rounded-lg border border-dashed border-zinc-200 p-3 text-sm dark:border-zinc-700',
                  theme.text.subtle
                )}
              >
                {`${label} ${detail}: cannot be restored (no snapshot was taken during this backup)`}
              </p>
            );
          }
          return (
            <OptionTile
              key={id}
              type="checkbox"
              label={label}
              checked={chosen.includes(id)}
              disabled={reason !== null}
              onChange={() =>
                setLeft(left.includes(id) ? left.filter((other) => other !== id) : [...left, id])
              }
            >
              <span className="block break-all font-mono">{detail}</span>
              {reason}
            </OptionTile>
          );
        })}
      </fieldset>
      <OptionTile
        type="checkbox"
        label="Keep files created after this backup"
        checked={keepExtraFiles}
        onChange={() => setKeepExtraFiles(!keepExtraFiles)}
      >
        By default the restored data matches the backup exactly, removing files that did not exist
        when it was taken. Keeping later files can leave applications (databases in particular) with
        inconsistent state.
      </OptionTile>
      <OptionTile
        type="checkbox"
        title="restic restore --sparse"
        label="Sparse restore"
        checked={sparse}
        onChange={() => setSparse(!sparse)}
      >
        Long runs of zeros are written as holes, so the restore never needs more disk space than the
        real data. Untick this if an application in the stack relies on preallocated files.
      </OptionTile>
    </FormModal>
  );
}
