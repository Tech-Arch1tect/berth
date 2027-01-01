import {
  ArrowPathIcon,
  CheckCircleIcon,
  ClockIcon,
  MinusCircleIcon,
  XCircleIcon,
} from '@heroicons/react/24/outline';
import { Button } from '../../../../shared/components/Button';
import { Tag } from '../../../../shared/components/Details';
import { Table } from '../../../../shared/components/Table';
import { cn } from '../../../../shared/utils/cn';
import type { UpdateStatus } from '../agentUpdate';

export interface ServerProgress {
  id: number;
  name: string;
  status: UpdateStatus;
  message?: string;
}

const RUNNING = { icon: ArrowPathIcon, tone: 'animate-spin text-info' };

const STATUSES: Record<UpdateStatus, { label: string; icon: typeof ClockIcon; tone: string }> = {
  pending: { label: 'Pending', icon: ClockIcon, tone: 'text-subtle' },
  updating_image: { label: 'Updating image tags...', ...RUNNING },
  pulling: { label: 'Pulling images...', ...RUNNING },
  restarting: { label: 'Restarting agent...', ...RUNNING },
  health_check: { label: 'Health check...', ...RUNNING },
  success: { label: 'Success', icon: CheckCircleIcon, tone: 'text-success' },
  failed: { label: 'Failed', icon: XCircleIcon, tone: 'text-danger' },
  skipped: { label: 'Skipped', icon: MinusCircleIcon, tone: 'text-subtle' },
};

const status = (row: ServerProgress) => {
  const { label, icon: Icon, tone } = STATUSES[row.status];
  return (
    <span className="inline-flex items-center gap-2">
      <Icon className={cn('h-5 w-5', tone)} />
      {label}
    </span>
  );
};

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
    { label: 'succeeded', count: count('success'), tone: 'success' },
    { label: 'failed', count: count('failed'), tone: 'danger' },
    { label: 'skipped', count: count('skipped'), tone: 'neutral' },
  ] as const;

  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="mr-2 text-lg font-medium text-strong">Update Progress</h2>
        {totals.map(
          (total) =>
            (total.count > 0 || total.label === 'succeeded') && (
              <Tag key={total.label} tone={total.tone}>{`${total.count} ${total.label}`}</Tag>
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
      <Table<ServerProgress>
        data={progress}
        keyExtractor={(row) => String(row.id)}
        columns={[
          { header: 'Server', render: (row) => row.name },
          { header: 'Status', render: status },
          { header: 'Message', render: (row) => row.message ?? '' },
        ]}
      />
    </section>
  );
}
