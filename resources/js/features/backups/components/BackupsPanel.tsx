import { useState } from 'react';
import { ArchiveBoxIcon, ArrowPathIcon, WrenchIcon } from '@heroicons/react/24/outline';
import { useMutation } from '@tanstack/react-query';
import { usePostApiV1ServersServeridStacksStacknameBackupsRebuild } from '../../../api/generated/backups/backups';
import type { Run } from '../../../api/generated/models';
import { Banner } from '../../../shared/components/Banner';
import { Button } from '../../../shared/components/Button';
import { ConfirmationModal } from '../../../shared/components/ConfirmationModal';
import { EmptyState } from '../../../shared/components/EmptyState';
import { LoadError } from '../../../shared/components/LoadError';
import { Modal } from '../../../shared/components/Modal';
import { theme } from '../../../shared/theme';
import { messageFromApiError } from '../../../shared/utils/api-errors';
import { cn } from '../../../shared/utils/cn';
import { formatBytes, formatRelativeTime } from '../../../shared/utils/formatters';
import { useOperationsContext } from '../../operations/contexts/OperationsContext';
import { useOperations } from '../../operations/hooks/useOperations';
import type { OperationRequest } from '../../operations/types';
import { useBackups } from '../hooks/useBackups';
import {
  buildCreateBackupOptions,
  buildRestoreOptions,
  describeRebuildResult,
  latestRepoSizeBytes,
} from '../utils';
import { BackupFileBrowser } from './BackupFileBrowser';
import { BackupList } from './BackupList';
import { BackupOptionsModal } from './BackupOptionsModal';
import { RestoreBackupModal } from './RestoreBackupModal';

interface BackupsPanelProps {
  serverid: number;
  stackname: string;
  canManage: boolean;
  canRestore: boolean;
  canStopStack: boolean;
  canWriteFiles: boolean;
  canManageSecrets: boolean;
  canBrowseFiles: boolean;
}

type OpenDialog =
  | { kind: 'backup' | 'rebuild' }
  | { kind: 'restore'; run: Run }
  | { kind: 'browse'; run: Run; componentId: string; label: string };

const Figure = ({ value, label, title }: { value: string; label: string; title?: string }) => (
  <div title={title}>
    <p className={cn('text-xl font-semibold tabular-nums', theme.text.strong)}>{value}</p>
    <p className={cn('text-xs', theme.text.muted)}>{label}</p>
  </div>
);

export function BackupsPanel({
  serverid,
  stackname,
  canManage,
  canRestore,
  canStopStack,
  canWriteFiles,
  canManageSecrets,
  canBrowseFiles,
}: BackupsPanelProps) {
  const [dialog, setDialog] = useState<OpenDialog | null>(null);
  const { operations } = useOperationsContext();
  const { startOperation } = useOperations({ serverid, stackname });
  const runs = (command: string) =>
    operations.some(
      (operation) =>
        operation.running &&
        operation.command === command &&
        operation.serverId === serverid &&
        operation.stackName === stackname
    );
  const restoring = runs('restore-backup');
  const working = restoring || runs('create-backup');
  const backups = useBackups(serverid, stackname, working);
  const { list, newestRuns, deletion } = backups;
  const listing = list.data;
  const locked = working || backups.backingUp;

  const start = useMutation({
    mutationFn: (operation: Pick<OperationRequest, 'command' | 'options'>) =>
      startOperation({ ...operation, services: [] }),
    onSuccess: () => {
      setDialog(null);
      backups.refetch();
    },
  });
  const startState = {
    pending: start.isPending,
    error: start.error ? messageFromApiError(start.error, 'It could not be started.') : null,
  };
  const rebuild = usePostApiV1ServersServeridStacksStacknameBackupsRebuild({
    mutation: { onSuccess: backups.refetch, onSettled: () => setDialog(null) },
  });
  const rebuilt = rebuild.data?.data;

  const open = (next: OpenDialog) => {
    start.reset();
    setDialog(next);
  };
  const close = () => setDialog(null);

  if (list.isError && !listing) {
    return (
      <EmptyState
        icon={ArchiveBoxIcon}
        title="Could not load this stack's backups"
        description={messageFromApiError(
          list.error,
          'The agent could not be reached; existing backups are unaffected.'
        )}
        variant="error"
        action={{ label: 'Try Again', onClick: backups.refetch }}
      />
    );
  }
  if (listing && !listing.enabled) {
    return (
      <EmptyState
        icon={ArchiveBoxIcon}
        title="Backups are not enabled for this server"
        description="An administrator can enable backups and set an encryption password for this server under Admin -> Servers. Keep the password safe: without it, backups cannot be restored."
        variant="info"
      />
    );
  }
  if (listing && !listing.configured) {
    return (
      <EmptyState
        icon={ArchiveBoxIcon}
        title="The agent has no backup storage configured"
        description="Backups are enabled for this server, but the agent does not have a storage location. Set BACKUP_LOCATION in the agent's environment to a host path where backup repositories should live."
        variant="info"
      />
    );
  }

  const newest = newestRuns?.[0];
  const repoSize = latestRepoSizeBytes(newestRuns ?? []);

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-200 p-4 dark:border-zinc-800">
        <div>
          <h3 className={cn('text-base font-semibold', theme.text.strong)}>Backups</h3>
          <p className={cn('text-xs', theme.text.muted)}>
            Incremental backups of the stack directory, bind mounts and volumes, stored on the agent
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            icon={ArrowPathIcon}
            aria-label="Refresh backups"
            title="Refresh backups"
            onClick={backups.refetch}
            className={cn(list.isFetching && '[&>svg]:animate-spin')}
          />
          {canManage && (
            <>
              <Button
                icon={WrenchIcon}
                aria-label="Rebuild backup history"
                title="Rebuild backup history"
                onClick={() => open({ kind: 'rebuild' })}
              />
              <Button tone="primary" disabled={locked} onClick={() => open({ kind: 'backup' })}>
                {locked ? 'Working…' : 'Back up'}
              </Button>
            </>
          )}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 border-b border-zinc-200 p-4 dark:border-zinc-800 sm:grid-cols-4">
        <Figure
          value={repoSize === null ? 'n/a' : formatBytes(repoSize)}
          label="Total backup size on disk"
          title="Measured after the most recent backup; deleting runs frees space that shows here after the next backup"
        />
        <Figure value={newestRuns ? String(backups.total) : 'n/a'} label="Backups" />
        <Figure
          value={newest ? formatRelativeTime(newest.started_at) : newestRuns ? 'Never' : 'n/a'}
          label={`Last backup${newest ? ` · ${newest.status}` : ''}`}
        />
        <Figure
          value={newest ? formatBytes(newest.size_bytes) : 'n/a'}
          label="Data size at last backup"
        />
      </div>

      <div className="space-y-2 px-4 pt-4 empty:hidden">
        <LoadError what="list of backups" query={list} />
        {locked && (
          <Banner tone="info">
            {`A ${restoring ? 'restore' : 'backup'} is running; live output is in the operations panel.`}
          </Banner>
        )}
        {deletion.error && <Banner tone="danger">{deletion.error}</Banner>}
        {rebuild.error && (
          <Banner tone="danger">
            {messageFromApiError(rebuild.error, 'Failed to rebuild the backup history')}
          </Banner>
        )}
      </div>

      <div className="min-h-0 flex-1 p-4">
        <BackupList
          backups={backups}
          locked={locked || deletion.dialog.isLoading}
          emptyDescription={
            canManage
              ? 'Take the first backup of this stack with the Back up button.'
              : 'No backups have been taken for this stack.'
          }
          onRestore={canRestore ? (run) => open({ kind: 'restore', run }) : undefined}
          onDelete={canManage ? deletion.ask : undefined}
          onBrowse={
            canBrowseFiles
              ? (run, componentId, label) => open({ kind: 'browse', run, componentId, label })
              : undefined
          }
        />
      </div>

      {dialog?.kind === 'backup' && (
        <BackupOptionsModal
          stackname={stackname}
          {...startState}
          canStopStack={canStopStack}
          onClose={close}
          onConfirm={(stopMode, label) =>
            start.mutate({
              command: 'create-backup',
              options: buildCreateBackupOptions(stopMode, label),
            })
          }
        />
      )}
      {dialog?.kind === 'restore' && (
        <RestoreBackupModal
          run={dialog.run}
          stackname={stackname}
          {...startState}
          canStopStack={canStopStack}
          canWriteFiles={canWriteFiles}
          canManageSecrets={canManageSecrets}
          onClose={close}
          onConfirm={(componentIds, keepExtraFiles, sparse) =>
            start.mutate({
              command: 'restore-backup',
              options: buildRestoreOptions(
                dialog.run.id,
                componentIds,
                keepExtraFiles,
                sparse,
                canStopStack
              ),
            })
          }
        />
      )}
      {dialog?.kind === 'browse' && (
        <BackupFileBrowser
          serverid={serverid}
          stackname={stackname}
          backupId={dialog.run.id}
          componentId={dialog.componentId}
          componentLabel={dialog.label}
          onClose={close}
        />
      )}
      <ConfirmationModal
        isOpen={dialog?.kind === 'rebuild'}
        onClose={close}
        onConfirm={() => rebuild.mutate({ serverid, stackname })}
        title="Rebuild backup history"
        message={`Read the backup repository of ${stackname} and add any backup runs that are missing from the history? The existing history is kept; nothing in the repository is changed.`}
        confirmText="Rebuild history"
        variant="info"
        isLoading={rebuild.isPending}
      />
      {rebuilt && (
        <Modal isOpen onClose={rebuild.reset} title="Backup history rebuilt" size="md">
          <p className={cn('text-sm', theme.text.standard)}>{describeRebuildResult(rebuilt)}</p>
          {rebuilt.output.length > 0 && (
            <pre
              className={cn(
                'mt-3 max-h-60 overflow-auto whitespace-pre-wrap rounded-lg p-3 font-mono text-xs',
                theme.surface.code
              )}
            >
              {rebuilt.output.join('\n')}
            </pre>
          )}
        </Modal>
      )}
    </div>
  );
}
