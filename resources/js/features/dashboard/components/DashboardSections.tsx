import { useState, type ReactNode } from 'react';
import { Link, type LinkProps } from '@tanstack/react-router';
import {
  ArrowPathIcon,
  ArrowRightIcon,
  CheckCircleIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  ExclamationTriangleIcon,
  ServerIcon,
  XCircleIcon,
} from '@heroicons/react/24/outline';
import type { OperationLogInfo } from '../../../api/generated/models';
import { LoadError } from '../../../shared/components/LoadError';
import { ServerStatusDot } from '../../../shared/components/ServerStatusBadge';
import { theme } from '../../../shared/theme';
import { cn } from '../../../shared/utils/cn';
import { SERVER_STATUS_LABEL } from '../../../shared/utils/serverStatus';
import { StatusBadge } from '../../operation-logs/components/badges';
import { operationDuration } from '../../operation-logs/duration';
import { FAILED_DAYS, type DashboardData } from '../hooks/useDashboard';

const heading = cn('text-sm font-bold uppercase tracking-wider', theme.text.subtle);
const headingLink = cn(
  'flex min-h-11 items-center gap-1 text-xs font-medium pointer-fine:min-h-0',
  theme.link.primary
);
const row =
  'flex min-h-11 items-center gap-3 px-3 py-2 text-sm transition-colors hover:bg-zinc-100 dark:hover:bg-zinc-800/60';

const Rows = ({ children }: { children: ReactNode }) => (
  <div className="divide-y divide-zinc-100 rounded-lg border border-zinc-200 dark:divide-zinc-800 dark:border-zinc-800">
    {children}
  </div>
);

const Note = ({
  icon: Icon,
  className = theme.text.muted,
  children,
}: {
  icon: typeof CheckCircleIcon;
  className?: string;
  children: string;
}) => (
  <p className={cn('flex items-center gap-2 rounded-md px-3 py-2.5 text-sm', className)}>
    <Icon className="h-4 w-4" />
    {children}
  </p>
);

const stacksOf = (id: number): LinkProps => ({
  to: '/servers/$serverid/stacks',
  params: { serverid: String(id) },
});
const failedOperations: LinkProps = {
  to: '/operation-logs',
  search: { status: 'failed', days: FAILED_DAYS },
};

export function ServersSection({ id, data }: { id: string; data: DashboardData }) {
  const { servers, serversQuery } = data;
  return (
    <section>
      <div id={id} className="mb-2 flex scroll-mt-4 items-center justify-between">
        <h2 className={heading}>Servers</h2>
        <Link to="/stacks" className={headingLink}>
          All stacks
          <ArrowRightIcon className="h-3 w-3" />
        </Link>
      </div>
      <LoadError what="list of servers" query={serversQuery} />
      {servers.length === 0 && !serversQuery.error && (
        <Rows>
          <div className={cn('p-8 text-center text-sm', theme.text.muted)}>
            <ServerIcon className="mx-auto mb-2 h-10 w-10" />
            No servers configured
          </div>
        </Rows>
      )}
      {servers.length > 0 && (
        <Rows>
          {servers.map(({ server, status, stats }) => (
            <Link
              key={server.id}
              {...stacksOf(server.id)}
              className={cn(row, status === 'disabled' && 'opacity-60')}
            >
              <ServerStatusDot status={status} />
              <div className="min-w-0 flex-1">
                <div className={cn('truncate font-medium', theme.text.strong)}>{server.name}</div>
                <div className={cn('truncate font-mono text-xs', theme.text.subtle)}>
                  {`${server.host}:${server.port}`}
                </div>
              </div>
              <span className={cn('shrink-0 text-xs', theme.text.muted)}>
                {SERVER_STATUS_LABEL[status]}
              </span>
              {stats && (
                <span
                  title={`${stats.healthy_stacks} healthy${stats.starting_stacks > 0 ? ` and ${stats.starting_stacks} starting` : ''} of ${stats.total_stacks} stacks`}
                  className={cn(
                    theme.badges.tag.base,
                    theme.badges.tag[stats.unhealthy_stacks > 0 ? 'warning' : 'neutral'],
                    'shrink-0 px-2 py-0.5 tabular-nums'
                  )}
                >
                  {`${stats.healthy_stacks}/${stats.total_stacks}`}
                </span>
              )}
              <ChevronRightIcon className={cn('h-4 w-4 shrink-0', theme.text.subtle)} />
            </Link>
          ))}
        </Rows>
      )}
    </section>
  );
}

export function AttentionSection({ id, data }: { id: string; data: DashboardData }) {
  const { servers, serversQuery, unreachable, failed, failedCount, attentionCount } = data;
  const failedShown = failed.data?.data ?? [];
  const entry = (key: string, link: LinkProps, icon: ReactNode, name: string, detail: string) => (
    <Link key={key} {...link} className={row}>
      {icon}
      <span className={cn('shrink-0 font-medium', theme.text.strong)}>{name}</span>
      <span className={cn('min-w-0 flex-1 truncate', theme.text.muted)}>{detail}</span>
      <ChevronRightIcon className={cn('h-4 w-4 shrink-0', theme.text.subtle)} />
    </Link>
  );

  return (
    <section>
      <h2 id={id} className={cn(heading, 'mb-2 scroll-mt-4')}>
        Needs attention
        {attentionCount > 0 && <span className="ml-2 tabular-nums">{attentionCount}</span>}
      </h2>
      <LoadError what="list of failed operations" query={failed} />
      {attentionCount > 0 && (
        <Rows>
          {unreachable.map(({ server }) =>
            entry(
              `offline-${server.id}`,
              stacksOf(server.id),
              <ServerStatusDot status="offline" />,
              server.name,
              'unreachable'
            )
          )}
          {servers.map(
            ({ server, stats }) =>
              stats &&
              stats.unhealthy_stacks > 0 &&
              entry(
                `unhealthy-${server.id}`,
                stacksOf(server.id),
                <ExclamationTriangleIcon className="h-4 w-4 shrink-0 text-amber-500" />,
                server.name,
                `${stats.unhealthy_stacks} of ${stats.total_stacks} stacks unhealthy`
              )
          )}
          {failedShown.map((log) =>
            entry(
              `failed-${log.id}`,
              failedOperations,
              <XCircleIcon className="h-4 w-4 shrink-0 text-red-500" />,
              log.command,
              [log.stack_name, log.server_name, `failed ${log.formatted_date}`]
                .filter(Boolean)
                .join(' · ')
            )
          )}
          {failedCount > failedShown.length && (
            <Link {...failedOperations} className={cn(row, 'font-medium', theme.link.primary)}>
              {`All ${failedCount} failed operations of the last ${FAILED_DAYS} days`}
            </Link>
          )}
        </Rows>
      )}
      {attentionCount === 0 &&
        !serversQuery.error &&
        !failed.error &&
        (data.checking ? (
          <Note icon={ArrowPathIcon}>Checking servers…</Note>
        ) : (
          <Note
            icon={CheckCircleIcon}
            className="bg-emerald-50 text-emerald-700 dark:bg-emerald-900/10 dark:text-emerald-400"
          >
            All systems healthy
          </Note>
        ))}
    </section>
  );
}

function ActivityRow({ log }: { log: OperationLogInfo }) {
  const content = (
    <div className="min-w-0 flex-1 space-y-1">
      <div className="flex items-center justify-between gap-2">
        <span className={cn('truncate font-mono', theme.text.strong)}>{log.command}</span>
        <StatusBadge log={log} />
      </div>
      <div className={cn('truncate', theme.text.muted)}>
        {[log.stack_name, log.server_name].filter(Boolean).join(' · ')}
      </div>
      <div className={cn('text-xs tabular-nums', theme.text.subtle)}>
        {[log.duration_ms ? operationDuration(log) : '', log.formatted_date]
          .filter(Boolean)
          .join(' · ')}
      </div>
    </div>
  );
  if (!log.stack_name || !log.server_id) return <div className="px-3 py-2 text-sm">{content}</div>;
  return (
    <Link
      to="/servers/$serverid/stacks/$stackname"
      params={{ serverid: String(log.server_id), stackname: log.stack_name }}
      className={row}
    >
      {content}
    </Link>
  );
}

export function ActivitySection({ id, data: { recent } }: { id: string; data: DashboardData }) {
  const [expanded, setExpanded] = useState(true);
  const logs = recent.data?.data ?? [];
  const Chevron = expanded ? ChevronDownIcon : ChevronRightIcon;
  return (
    <section>
      <div id={id} className="mb-2 flex scroll-mt-4 items-center justify-between">
        <h2 className={heading}>
          <button
            type="button"
            aria-expanded={expanded}
            onClick={() => setExpanded(!expanded)}
            className="flex min-h-11 items-center gap-1.5 uppercase tracking-wider pointer-fine:min-h-0"
          >
            <Chevron className="h-4 w-4" />
            Recent activity
          </button>
        </h2>
        <Link to="/operation-logs" className={headingLink}>
          View all logs
        </Link>
      </div>
      {expanded && (
        <>
          <LoadError what="recent activity" query={recent} />
          {recent.isLoading && <Note icon={ArrowPathIcon}>Loading...</Note>}
          {logs.length > 0 && (
            <Rows>
              {logs.map((log) => (
                <ActivityRow key={log.id} log={log} />
              ))}
            </Rows>
          )}
          {logs.length === 0 && recent.isSuccess && (
            <Note icon={CheckCircleIcon}>No recent operations</Note>
          )}
        </>
      )}
    </section>
  );
}
