import {
  ArrowPathIcon,
  CheckCircleIcon,
  ClockIcon,
  MinusCircleIcon,
  XCircleIcon,
} from '@heroicons/react/24/outline';
import { Button } from '../../../../shared/components/Button';
import { Table } from '../../../../shared/components/Table';
import { cn } from '../../../../shared/utils/cn';
import { theme } from '../../../../shared/theme';
import type { UpdateStatus } from '../agentUpdate';

export interface ServerProgress {
  id: number;
  name: string;
  status: UpdateStatus;
  message?: string;
}

const RUNNING = { icon: ArrowPathIcon, tone: cn('animate-spin', theme.text.info) };

const STATUSES: Record<UpdateStatus, { label: string; icon: typeof ClockIcon; tone: string }> = {
  pending: { label: 'Pending', icon: ClockIcon, tone: theme.text.subtle },
  updating_image: { label: 'Updating image tags...', ...RUNNING },
  pulling: { label: 'Pulling images...', ...RUNNING },
  restarting: { label: 'Restarting agent...', ...RUNNING },
  health_check: { label: 'Health check...', ...RUNNING },
  success: { label: 'Success', icon: CheckCircleIcon, tone: theme.text.success },
  failed: { label: 'Failed', icon: XCircleIcon, tone: theme.text.danger },
  skipped: { label: 'Skipped', icon: MinusCircleIcon, tone: theme.text.subtle },
};

const status = (row: ServerProgress) => {
  const { label, icon: Icon, tone } = STATUSES[row.status];
  return (
    <span className={cn('inline-flex items-center gap-2 text-sm', theme.text.standard)}>
      <Icon className={cn('h-5 w-5', tone)} />
      {label}
    </span>
  );
};

const message = (row: ServerProgress) => (
  <span className={cn('break-words text-sm', theme.text.muted)}>{row.message}</span>
);

interface UpdateProgressProps {
  progress: ServerProgress[];
  isUpdating: boolean;
  isStopping: boolean;
  onCancel: () => void;
  onReset: () => void;
}

export function UpdateProgress({
  progress,
  isUpdating,
  isStopping,
  onCancel,
  onReset,
}: UpdateProgressProps) {
  const count = (wanted: UpdateStatus) => progress.filter((row) => row.status === wanted).length;
  const totals = [
    { label: 'succeeded', count: count('success'), tone: theme.badges.tag.success },
    { label: 'failed', count: count('failed'), tone: theme.badges.tag.danger },
    { label: 'skipped', count: count('skipped'), tone: theme.badges.tag.neutral },
  ];

  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className={cn('mr-2 text-lg font-medium', theme.text.strong)}>Update Progress</h2>
        {totals.map(
          (total) =>
            (total.count > 0 || total.label === 'succeeded') && (
              <span key={total.label} className={cn(theme.badges.tag.base, total.tone)}>
                {`${total.count} ${total.label}`}
              </span>
            )
        )}
        <div className="ml-auto">
          {isUpdating ? (
            <Button
              tone="danger"
              onClick={onCancel}
              pending={isStopping}
              pendingLabel="Stopping after this server"
            >
              Cancel Update
            </Button>
          ) : (
            <Button onClick={onReset}>Start New Update</Button>
          )}
        </div>
      </div>
      <div className={theme.table.panel}>
        <Table<ServerProgress>
          data={progress}
          keyExtractor={(row) => String(row.id)}
          columns={[
            {
              key: 'server',
              header: 'Server',
              render: (row) => <span className={theme.text.standard}>{row.name}</span>,
            },
            { key: 'status', header: 'Status', render: status },
            { key: 'message', header: 'Message', render: message },
          ]}
          renderCard={(row) => (
            <div className="space-y-1">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className={cn('text-sm font-medium', theme.text.standard)}>{row.name}</span>
                {status(row)}
              </div>
              {message(row)}
            </div>
          )}
        />
      </div>
    </section>
  );
}
