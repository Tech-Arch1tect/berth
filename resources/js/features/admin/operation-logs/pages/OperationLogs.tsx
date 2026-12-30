import {
  useGetApiV1AdminOperationLogs,
  useGetApiV1AdminOperationLogsId,
  useGetApiV1AdminOperationLogsStats,
} from '../../../../api/generated/admin/admin';
import { useDocumentTitle } from '../../../../shared/hooks/useDocumentTitle';
import { OperationDetail } from '../../../operation-logs/components/OperationDetail';
import { OperationHistory } from '../../../operation-logs/components/OperationHistory';
import { useOperationFilters } from '../../../operation-logs/hooks/useOperationFilters';

function Detail({ id }: { id: number }) {
  return <OperationDetail query={useGetApiV1AdminOperationLogsId(id)} showUser />;
}

export default function OperationLogs() {
  useDocumentTitle('Operation Logs');
  const state = useOperationFilters();
  return (
    <OperationHistory
      title="Operation Logs"
      subtitle="View Docker stack operation history across all users"
      showUser
      state={state}
      query={useGetApiV1AdminOperationLogs(state.params)}
      statsQuery={useGetApiV1AdminOperationLogsStats()}
      renderDetail={({ id }) => <Detail key={id} id={id} />}
    />
  );
}
