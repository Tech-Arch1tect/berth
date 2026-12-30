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
import { cn } from '../../../shared/utils/cn';
import { theme } from '../../../shared/theme';

type Badge = [
  icon: typeof ClockIcon,
  tone: 'neutral' | 'info' | 'success' | 'danger' | 'warning',
  label: string,
];

const show = ([Icon, tone, label]: Badge) => (
  <span className={cn(theme.badges.tag.base, theme.badges.tag[tone])}>
    <Icon className="h-3 w-3" />
    {label}
  </span>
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
