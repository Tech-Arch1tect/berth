import { ServerIcon } from '@heroicons/react/24/outline';
import { messageFromApiError } from '../utils/api-errors';
import { EmptyState } from './EmptyState';
import { LoadingSpinner } from './LoadingSpinner';

interface ServerPendingProps {
  query: { isLoading: boolean; error: unknown; refetch: () => unknown };
}

export function ServerPending({ query }: ServerPendingProps) {
  if (query.isLoading) {
    return <LoadingSpinner size="lg" text="Loading server..." fullScreen />;
  }
  return (
    <EmptyState
      icon={ServerIcon}
      variant="error"
      title="The server could not be loaded"
      description={messageFromApiError(query.error, 'The server did not answer.')}
      action={{ label: 'Try Again', onClick: () => void query.refetch() }}
    />
  );
}
