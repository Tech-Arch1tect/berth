import { useGetApiV1OperationLogs } from '../../../api/generated/operation-logs/operation-logs';
import type { OperationLogInfo } from '../../../api/generated/models';

export interface ActivitySummary {
  recentOperations: OperationLogInfo[];
  failedOperations: OperationLogInfo[];
  loading: boolean;
  error: string | null;
  isFetching: boolean;
  refetch: () => void;
}

export const useDashboardActivity = (): ActivitySummary => {
  const recent = useGetApiV1OperationLogs({
    page: 1,
    page_size: 10,
    days_back: 7,
  });

  const failed = useGetApiV1OperationLogs({
    page: 1,
    page_size: 5,
    status: 'failed',
    days_back: 7,
  });

  return {
    recentOperations: recent.data?.data ?? [],
    failedOperations: failed.data?.data ?? [],
    loading: recent.isLoading || failed.isLoading,
    error: recent.error || failed.error ? 'Failed to load activity data' : null,
    isFetching: recent.isFetching || failed.isFetching,
    refetch: () => {
      void recent.refetch();
      void failed.refetch();
    },
  };
};
