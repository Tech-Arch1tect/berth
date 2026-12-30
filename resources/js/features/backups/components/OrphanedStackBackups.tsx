import { Banner } from '../../../shared/components/Banner';
import { LoadError } from '../../../shared/components/LoadError';
import { theme } from '../../../shared/theme';
import { cn } from '../../../shared/utils/cn';
import { useBackups } from '../hooks/useBackups';
import { BackupList } from './BackupList';

export function OrphanedStackBackups({
  serverid,
  stackname,
}: {
  serverid: number;
  stackname: string;
}) {
  const backups = useBackups(serverid, stackname);
  const { list, deletion } = backups;

  return (
    <div className="space-y-3 px-4 pb-4">
      <p className={cn('text-sm', theme.text.muted)}>
        The stack directory is gone, so these backups cannot be restored until a stack of this name
        exists again. Deleting one removes its snapshots from the repository.
      </p>
      <LoadError what="backups of this stack" query={list} />
      {deletion.error && <Banner tone="danger">{deletion.error}</Banner>}
      {(list.data || list.isLoading) && (
        <div className="h-[28rem] overflow-hidden rounded-lg border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900">
          <BackupList
            backups={backups}
            locked={deletion.dialog.isLoading}
            emptyDescription="No backups remain for this stack."
            onDelete={deletion.ask}
          />
        </div>
      )}
    </div>
  );
}
