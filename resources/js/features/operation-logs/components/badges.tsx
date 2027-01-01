import {
  CheckCircleIcon,
  ClockIcon,
  CpuChipIcon,
  ExclamationTriangleIcon,
  QuestionMarkCircleIcon,
  UserIcon,
  XCircleIcon,
} from '@heroicons/react/24/outline';
import type { OperationLogInfo } from '../../../api/generated/models';
import { Tag, type Tone } from '../../../shared/components/Details';

type Badge = [icon: typeof ClockIcon, tone: Tone, label: string];

const show = ([icon, tone, label]: Badge) => (
  <Tag icon={icon} tone={tone}>
    {label}
  </Tag>
);

const SCHEDULED: Badge = [ClockIcon, 'info', 'Scheduled'];
const TRIGGERS = new Map<string, Badge>([
  ['scheduled', SCHEDULED],
  ['cron', SCHEDULED],
  ['api', [CpuChipIcon, 'info', 'API']],
]);

export function TriggerBadge({ source }: { source: string }) {
  return show(TRIGGERS.get(source) ?? [UserIcon, 'neutral', 'Manual']);
}

export function StatusBadge({ log }: { log: OperationLogInfo }) {
  if (log.is_incomplete) return show([ExclamationTriangleIcon, 'warning', 'Incomplete']);
  if (log.success == null) return show([QuestionMarkCircleIcon, 'neutral', 'Unknown']);
  return show(
    log.success ? [CheckCircleIcon, 'success', 'Success'] : [XCircleIcon, 'danger', 'Failed']
  );
}
