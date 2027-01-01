import type { ReactNode } from 'react';
import { DetailList, JsonBlock } from '../../../../shared/components/Details';
import type { SecurityAuditLogInfo } from '../../../../api/generated/models';
import { CategoryBadge, OutcomeBadge, SeverityBadge } from './badges';

export function AuditDetail({ log }: { log: SecurityAuditLogInfo }) {
  const mono = 'break-all font-mono text-xs text-muted';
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
        {log.target_type && <div className="text-xs text-muted">Type: {log.target_type}</div>}
      </>,
    ],
    ['Timestamp', new Date(log.created_at).toLocaleString()],
    [
      'Failure Reason',
      log.failure_reason && <span className="text-danger">{log.failure_reason}</span>,
    ],
    ['Metadata', log.metadata && log.metadata !== '{}' && <JsonBlock text={log.metadata} />],
    ['User Agent', log.actor_user_agent && <span className={mono}>{log.actor_user_agent}</span>],
    ['Session ID', log.session_id && <span className={mono}>{log.session_id}</span>],
  ];

  return <DetailList rows={rows} />;
}
