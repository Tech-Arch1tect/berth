import {
  useGetApiV1OperationLogs,
  useGetApiV1OperationLogsId,
  useGetApiV1OperationLogsStats,
} from '../../../api/generated/operation-logs/operation-logs';
import { useDocumentTitle } from '../../../shared/hooks/useDocumentTitle';
import { RunningOperationsPanel } from '../../operations/components/RunningOperationsPanel';
import { OperationDetail } from '../components/OperationDetail';
import { OperationHistory } from '../components/OperationHistory';
import { useOperationFilters } from '../hooks/useOperationFilters';

function Detail({ id }: { id: number }) {
  return <OperationDetail query={useGetApiV1OperationLogsId(id)} />;
}

export default function OperationLogs() {
  useDocumentTitle('My Operation Logs');
  const state = useOperationFilters();
  return (
    <OperationHistory
      title="Activity"
      subtitle="View your Docker stack operation history"
      banner={<RunningOperationsPanel />}
      state={state}
      query={useGetApiV1OperationLogs(state.params)}
      statsQuery={useGetApiV1OperationLogsStats()}
      renderDetail={({ id }) => <Detail key={id} id={id} />}
    />
  );
}
