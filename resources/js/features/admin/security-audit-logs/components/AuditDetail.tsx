import type { ReactNode } from 'react';
import { cn } from '../../../../shared/utils/cn';
import { theme } from '../../../../shared/theme';
import type { SecurityAuditLogInfo } from '../../../../api/generated/models';
import { CategoryBadge, OutcomeBadge, SeverityBadge } from './badges';

function prettyJson(text: string) {
  try {
    return JSON.stringify(JSON.parse(text), null, 2);
  } catch {
    return text;
  }
}

export function AuditDetail({ log }: { log: SecurityAuditLogInfo }) {
  const mono = cn('break-all font-mono text-xs', theme.text.muted);
  const rows: [string, ReactNode][] = [
    ['Event Type', <span className="font-medium">{log.event_type}</span>],
    ['Category', <CategoryBadge category={log.event_category} />],
    ['Severity', <SeverityBadge severity={log.severity} />],
    ['Status', <OutcomeBadge success={log.success} />],
    [
      'Actor',
      <>
        <div>{log.actor_username || 'n/a'}</div>
        <div className={mono}>{log.actor_ip}</div>
      </>,
    ],
    [
      'Target',
      <>
        <div>{log.target_name || 'n/a'}</div>
        {log.target_type && (
          <div className={cn('text-xs', theme.text.muted)}>Type: {log.target_type}</div>
        )}
      </>,
    ],
    ['Timestamp', new Date(log.created_at).toLocaleString()],
    [
      'Failure Reason',
      log.failure_reason && <span className={theme.text.danger}>{log.failure_reason}</span>,
    ],
    [
      'Metadata',
      log.metadata && log.metadata !== '{}' && (
        <pre className={cn('overflow-x-auto rounded p-3 text-xs', theme.surface.code)}>
          {prettyJson(log.metadata)}
        </pre>
      ),
    ],
    ['User Agent', log.actor_user_agent && <span className={mono}>{log.actor_user_agent}</span>],
    ['Session ID', log.session_id && <span className={mono}>{log.session_id}</span>],
  ];

  return (
    <dl className="divide-y divide-zinc-200 dark:divide-zinc-700">
      {rows.map(
        ([label, value]) =>
          value && (
            <div key={label} className="py-2">
              <dt className={cn('text-xs font-medium uppercase tracking-wider', theme.text.muted)}>
                {label}
              </dt>
              <dd className={cn('mt-1 text-sm', theme.text.standard)}>{value}</dd>
            </div>
          )
      )}
    </dl>
  );
}
