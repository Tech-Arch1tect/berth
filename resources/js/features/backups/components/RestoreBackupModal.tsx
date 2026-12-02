import { useState } from 'react';
import type { Component, Run } from '../../../api/generated/models';
import { Modal } from '../../../shared/components/Modal';
import { cn } from '../../../shared/utils/cn';
import { theme } from '../../../shared/theme';
import { formatDate } from '../../../shared/utils/formatters';
import { describeComponent, restorableComponents, restoreDenialReason } from '../utils';

interface RestoreBackupModalProps {
  isOpen: boolean;
  run: Run;
  stackname: string;
  isStarting: boolean;
  onClose: () => void;
  onConfirm: (componentIds: string[], keepExtraFiles: boolean, sparse: boolean) => void;
  canStopStack: boolean;
  canWriteFiles: boolean;
  canManageSecrets: boolean;
}

export function RestoreBackupModal(props: RestoreBackupModalProps) {
  return props.isOpen ? <RestoreBackupForm key={props.run.id} {...props} /> : null;
}

function RestoreBackupForm({
  isOpen,
  run,
  stackname,
  isStarting,
  onClose,
  onConfirm,
  canStopStack,
  canWriteFiles,
  canManageSecrets,
}: RestoreBackupModalProps) {
  const restorable = restorableComponents(run);
  const denial = (component: Component) =>
    restoreDenialReason(component, { canWriteFiles, canManageSecrets });
  const [selected, setSelected] = useState(
    () =>
      new Set(restorable.filter((component) => !denial(component)).map((component) => component.id))
  );
  const [keepExtraFiles, setKeepExtraFiles] = useState(false);
  const [sparse, setSparse] = useState(true);

  const toggle = (id: string) => {
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const notRestorable = run.components.filter((component) => !component.snapshot_id);

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={`Restore backup into ${stackname}`}
      subtitle={`Backup from ${formatDate(run.started_at)}`}
      size="md"
      fullScreenOnMobile
      footer={
        <div className="flex w-full flex-col gap-2">
          <p className={cn('text-xs', 'text-red-700 dark:text-red-400')}>
            This overwrites the selected data of {stackname} with its state from{' '}
            {formatDate(run.started_at)}.{' '}
            {canStopStack
              ? 'The stack is stopped for the restore and started again afterwards.'
              : 'Stopping the stack needs the stacks.manage permission, so the restore is refused while any of its containers run.'}
          </p>
          <div className="flex gap-2 justify-end">
            <button
              type="button"
              onClick={onClose}
              disabled={isStarting}
              className={cn(
                'px-4 py-2 rounded-lg text-sm font-medium min-h-[44px]',
                theme.surface.muted,
                theme.text.standard
              )}
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() =>
                onConfirm(
                  restorable
                    .filter((component) => selected.has(component.id) && !denial(component))
                    .map((component) => component.id),
                  keepExtraFiles,
                  sparse
                )
              }
              disabled={isStarting || selected.size === 0}
              className={cn(
                'px-4 py-2 rounded-lg text-sm font-medium min-h-[44px]',
                'bg-red-600 text-white hover:bg-red-500 disabled:opacity-50'
              )}
            >
              {isStarting
                ? 'Starting…'
                : `Restore ${selected.size} ${selected.size === 1 ? 'component' : 'components'}`}
            </button>
          </div>
        </div>
      }
    >
      <div className="space-y-4">
        <fieldset className="space-y-2">
          <legend className={cn('text-sm font-medium mb-2', theme.text.strong)}>
            What to restore
          </legend>
          {restorable.map((component) => {
            const { label, detail } = describeComponent(component);
            const reason = denial(component);
            return (
              <label
                key={component.id}
                className={cn(
                  'flex gap-3 rounded-lg border p-3 min-h-[44px]',
                  reason ? 'cursor-not-allowed opacity-60' : 'cursor-pointer',
                  selected.has(component.id)
                    ? 'border-teal-500 ring-1 ring-teal-500'
                    : 'border-zinc-200 dark:border-zinc-700'
                )}
              >
                <input
                  type="checkbox"
                  className="mt-1 shrink-0"
                  checked={selected.has(component.id)}
                  disabled={reason !== null}
                  onChange={() => reason === null && toggle(component.id)}
                />
                <span className="min-w-0">
                  <span className={cn('block text-sm font-medium', theme.text.strong)}>
                    {label}
                  </span>
                  {detail && (
                    <span className={cn('block text-xs font-mono break-all', theme.text.muted)}>
                      {detail}
                    </span>
                  )}
                  {reason && (
                    <span className={cn('block text-xs mt-0.5', theme.text.muted)}>{reason}</span>
                  )}
                </span>
              </label>
            );
          })}
          {notRestorable.map((component) => {
            const { label, detail } = describeComponent(component);
            return (
              <div
                key={component.id}
                className={cn(
                  'rounded-lg border border-dashed p-3',
                  'border-zinc-200 dark:border-zinc-700'
                )}
              >
                <span className={cn('block text-sm', theme.text.subtle)}>
                  {label} {detail && <span className="font-mono">{detail}</span>}: cannot be
                  restored (no snapshot was taken during this backup)
                </span>
              </div>
            );
          })}
        </fieldset>

        <label className="flex gap-3 items-start cursor-pointer">
          <input
            type="checkbox"
            className="mt-1 shrink-0"
            checked={keepExtraFiles}
            onChange={() => setKeepExtraFiles((value) => !value)}
          />
          <span>
            <span className={cn('block text-sm font-medium', theme.text.strong)}>
              Keep files created after this backup
            </span>
            <span className={cn('block text-xs mt-0.5', theme.text.muted)}>
              By default the restored data matches the backup exactly, removing files that did not
              exist when it was taken. Keeping later files can leave applications (databases in
              particular) with inconsistent state.
            </span>
          </span>
        </label>

        <label className="flex gap-3 items-start cursor-pointer" title="restic restore --sparse">
          <input
            type="checkbox"
            className="mt-1 shrink-0"
            checked={sparse}
            onChange={() => setSparse((value) => !value)}
          />
          <span>
            <span className={cn('block text-sm font-medium', theme.text.strong)}>
              Sparse restore
            </span>
            <span className={cn('block text-xs mt-0.5', theme.text.muted)}>
              Long runs of zeros are written as holes, so the restore never needs more disk space
              than the real data. Untick this if an application in the stack relies on preallocated
              files.
            </span>
          </span>
        </label>
      </div>
    </Modal>
  );
}
