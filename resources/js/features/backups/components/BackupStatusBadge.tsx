import {
  ArrowPathIcon,
  CheckCircleIcon,
  ExclamationTriangleIcon,
  XCircleIcon,
} from '@heroicons/react/24/outline';
import { Tag } from '../../../shared/components/Details';
import { cn } from '../../../shared/utils/cn';

const STATUSES = new Map([
  ['completed', { label: 'Completed', tone: 'success', icon: CheckCircleIcon }],
  ['failed', { label: 'Failed', tone: 'danger', icon: XCircleIcon }],
  ['interrupted', { label: 'Interrupted', tone: 'warning', icon: ExclamationTriangleIcon }],
  ['running', { label: 'Running', tone: 'info', icon: ArrowPathIcon }],
] as const);

export function BackupStatusBadge({ status }: { status: string }) {
  const known = STATUSES.get(status as 'completed');
  if (!known) return <Tag>{status}</Tag>;
  const { icon: Icon, label, tone } = known;
  return (
    <Tag tone={tone}>
      <Icon className={cn('h-3.5 w-3.5', status === 'running' && 'animate-spin')} aria-hidden />
      {label}
    </Tag>
  );
}
