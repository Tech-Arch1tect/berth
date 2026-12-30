import type { OperationLogDetailData } from '../../../api/generated/models';
import { DetailList, JsonBlock } from '../../../shared/components/Details';
import { LoadError } from '../../../shared/components/LoadError';
import { LoadingSpinner } from '../../../shared/components/LoadingSpinner';
import { operationDuration } from '../duration';
import { OperationOutput } from './OperationOutput';
import { StatusBadge, TriggerBadge } from './badges';

const choices = (json?: string) => json && json !== '[]' && <JsonBlock text={json} />;

interface OperationDetailProps {
  query: { data?: { data?: OperationLogDetailData }; error: unknown; refetch: () => unknown };
  showUser?: boolean;
}

export function OperationDetail({ query, showUser = false }: OperationDetailProps) {
  const detail = query.data?.data;
  if (!detail) {
    return query.error ? (
      <LoadError what="operation" query={query} />
    ) : (
      <LoadingSpinner size="sm" text="Loading operation..." />
    );
  }
  const { log, messages } = detail;
  return (
    <div className="space-y-6">
      <DetailList
        rows={[
          ['Status', <StatusBadge log={log} />],
          ['Command', log.command],
          ['Stack', log.stack_name],
          ['Server', log.server_name],
          ['User', showUser && log.user_name],
          ['Trigger', <TriggerBadge source={log.trigger_source} />],
          ['Started', log.formatted_date],
          ['Duration', operationDuration(log)],
          ['Exit code', String(log.exit_code ?? 'n/a')],
          ['Options', choices(log.options)],
          ['Services', choices(log.services)],
          ['Operation ID', <span className="break-all font-mono text-xs">{log.operation_id}</span>],
        ]}
      />
      <OperationOutput messages={messages} />
    </div>
  );
}
