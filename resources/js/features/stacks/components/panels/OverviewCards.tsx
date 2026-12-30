import type { ReactNode } from 'react';
import { Link } from '@tanstack/react-router';
import { useGetApiV1ServersServeridStacksStacknameBackups } from '../../../../api/generated/backups/backups';
import type { ImageUpdate } from '../../../../api/generated/models';
import { useGetApiV1OperationLogs } from '../../../../api/generated/operation-logs/operation-logs';
import { useServerStack } from '../../../../shared/contexts/ServerStackContext';
import { theme } from '../../../../shared/theme';
import { messageFromApiError } from '../../../../shared/utils/api-errors';
import { cn } from '../../../../shared/utils/cn';
import { formatBytes, formatRelativeTime } from '../../../../shared/utils/formatters';
import { operationName } from '../../../operations/utils/operationText';
import { useLatestScan } from '../../../vulnerability-scan/hooks/useScans';
import { isScanning, scanHasResults, scanStatusInfo } from '../../../vulnerability-scan/scanStatus';
import type { Loadable } from '../../hooks/stackQueries';
import type { SidebarSelection } from '../sidebar/types';

interface Summary {
  value: string;
  detail?: string;
  tone?: 'danger' | 'warning' | 'info';
}

const cardClass =
  'block h-full w-full rounded-lg border border-zinc-200 bg-white p-4 text-left transition-colors hover:border-teal-400 dark:border-zinc-800 dark:bg-zinc-900 dark:hover:border-teal-600';

const CardText = ({ title, value, detail, tone }: Summary & { title: string }) => (
  <>
    <span className={cn('block text-xs', theme.text.muted)}>{title}</span>
    <span className={cn('mt-1 block font-semibold', theme.text[tone ?? 'strong'])}>{value}</span>
    {detail && (
      <span className={cn('mt-0.5 block break-words text-xs', theme.text.subtle)}>{detail}</span>
    )}
  </>
);

function summaryOf<T>(query: Loadable<T>, describe: (data: T) => Summary): Summary {
  if (query.data !== undefined) return describe(query.data);
  if (!query.error) return { value: '...' };
  return {
    value: 'unknown',
    detail: messageFromApiError(query.error, 'The server did not answer.'),
    tone: 'warning',
  };
}

const updateSummary = (updates: ImageUpdate[], lastChecked: string | null): Summary => {
  const detail = lastChecked ? `checked ${formatRelativeTime(lastChecked)}` : undefined;
  const available = updates.filter((u) => !u.check_error && u.update_available).length;
  const failed = updates.filter((u) => u.check_error).length;
  if (available > 0) return { value: `${available} available`, detail, tone: 'info' };
  if (failed > 0) {
    return {
      value: `${failed} ${failed === 1 ? 'check' : 'checks'} failed`,
      detail,
      tone: 'warning',
    };
  }
  return updates.length === 0 ? { value: 'Not checked yet' } : { value: 'Up to date', detail };
};

interface OverviewCardsProps {
  imageUpdates: Loadable<ImageUpdate[]>;
  lastChecked: string | null;
  canViewBackups: boolean;
  onSelect: (selection: SidebarSelection) => void;
}

const LOGS_READ = 50;

export function OverviewCards({
  imageUpdates,
  lastChecked,
  canViewBackups,
  onSelect,
}: OverviewCardsProps) {
  const { serverId, stackName } = useServerStack();
  const { latest, noScans } = useLatestScan(serverId, stackName);
  const backups = useGetApiV1ServersServeridStacksStacknameBackups(
    serverId,
    stackName,
    { limit: 1, offset: 0 },
    { query: { enabled: canViewBackups, select: ({ data }) => data } }
  );
  const logs = useGetApiV1OperationLogs({
    page_size: LOGS_READ,
    server_id: String(serverId),
    stack_name: stackName,
  });

  const security = noScans
    ? ({ value: 'Never scanned', tone: 'warning' } as const)
    : summaryOf(latest, ({ scan, summary }) => {
        const detail = `${formatRelativeTime(scan.started_at)}${scan.full_coverage ? '' : ', some services only'}`;
        if (isScanning(scan.status)) return { value: 'Scanning...', detail };
        if (!scanHasResults(scan.status) || !summary) {
          return { value: `Scan: ${scanStatusInfo(scan.status).label}`, detail, tone: 'danger' };
        }
        const { critical, high, total } = summary;
        if (critical + high > 0) {
          return {
            value: `${critical} critical, ${high} high`,
            detail,
            tone: critical > 0 ? 'danger' : 'warning',
          };
        }
        return { value: total > 0 ? `${total}, none critical or high` : 'Nothing found', detail };
      });

  const backup = summaryOf(backups, ({ enabled, configured, runs }) => {
    if (!enabled || !configured) return { value: 'Not set up' };
    const newest = runs[0];
    if (!newest) return { value: 'None yet', tone: 'warning' };
    const when = formatRelativeTime(newest.started_at);
    if (newest.status === 'running') return { value: 'Running', detail: `started ${when}` };
    if (newest.status !== 'completed') return { value: 'Failed', detail: when, tone: 'danger' };
    return {
      value: when,
      detail: `${formatBytes(newest.size_bytes)}${newest.components_with_errors > 0 ? ', with errors' : newest.verified ? ', verified' : ''}`,
      tone: newest.components_with_errors > 0 ? 'warning' : undefined,
    };
  });

  const operation = summaryOf(logs, ({ data, meta }) => {
    const newest = data?.find(({ stack_name }) => stack_name === stackName);
    if (!newest) return { value: (meta?.totalCount ?? 0) > LOGS_READ ? 'n/a' : 'None yet' };
    const when = formatRelativeTime(newest.start_time ?? newest.created_at);
    const outcome = newest.is_incomplete
      ? 'not finished'
      : newest.success
        ? 'successful'
        : 'failed';
    return {
      value: operationName(newest.command),
      detail: `${outcome}, ${when}`,
      tone: outcome === 'failed' ? 'danger' : undefined,
    };
  });

  const card = (title: string, tab: 'images' | 'security' | 'backups', summary: Summary) => (
    <button type="button" className={cardClass} onClick={() => onSelect({ type: tab })}>
      <CardText title={title} {...summary} />
    </button>
  );
  const cards: ReactNode[] = [
    card(
      'Image updates',
      'images',
      summaryOf(imageUpdates, (updates) => updateSummary(updates, lastChecked))
    ),
    card('Security', 'security', security),
    canViewBackups && card('Backup', 'backups', backup),
    <Link to="/operation-logs" search={{ q: stackName }} className={cardClass}>
      <CardText title="Your last operation" {...operation} />
    </Link>,
  ];

  return (
    <ul className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {cards.map((item, index) => item && <li key={index}>{item}</li>)}
    </ul>
  );
}
