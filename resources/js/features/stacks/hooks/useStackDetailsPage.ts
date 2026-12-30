import { useState, useCallback } from 'react';
import { useStackDetails } from './useStackDetails';
import {
  useStackEnvironment,
  useStackNetworks,
  useStackPermissions,
  useStackStats,
  useStackVolumes,
} from './stackQueries';
import { useStackWebSocket } from './useStackWebSocket';
import { showOutcome, useOperations } from '../../operations/hooks/useOperations';
import { showToast } from '../../../shared/utils/toast';
import { messageFromApiError } from '../../../shared/utils/api-errors';
import { OperationRequest } from '../../operations/types';
import { startingText } from '../../operations/utils/operationText';
import {
  generateStackDocumentation,
  downloadMarkdown,
  copyToClipboard,
} from '../utils/generateStackDocumentation';

export interface UseStackDetailsPageOptions {
  serverid: number;
  stackname: string;
  showStats?: boolean;
}

export function useStackDetailsPage({
  serverid,
  stackname,
  showStats = false,
}: UseStackDetailsPageOptions) {
  const [advancedOperationsOpen, setAdvancedOperationsOpen] = useState(false);
  const [quickOperation, setQuickOperation] = useState<string>();

  const stackDetailsQuery = useStackDetails({ serverid, stackname });
  const networksQuery = useStackNetworks(serverid, stackname);
  const volumesQuery = useStackVolumes(serverid, stackname);
  const environmentQuery = useStackEnvironment(serverid, stackname);
  const stackStatsQuery = useStackStats(serverid, stackname, showStats);
  const { connectionStatus } = useStackWebSocket({ serverid, stackname });
  const { data: permissions = [] } = useStackPermissions(serverid, stackname);

  const handleRefreshAll = async () => {
    const results = await Promise.all([
      stackDetailsQuery.refetch(),
      networksQuery.refetch(),
      volumesQuery.refetch(),
      environmentQuery.refetch(),
    ]);
    if (results.some((result) => result.isError)) showToast.error('Some data failed to refresh');
  };

  const { startOperation } = useOperations({
    serverid,
    stackname,
    onFinished: (outcome) => {
      setQuickOperation(undefined);
      showOutcome(outcome);
      void handleRefreshAll();
    },
  });

  const handleQuickOperation = async (operation: OperationRequest) => {
    const { command, services } = operation;
    const [service] = services;
    setQuickOperation(service ? `${command}:${service}` : `stack:${command}`);
    showToast.info(startingText(command, service ?? `stack ${stackname}`));
    try {
      await startOperation(operation);
    } catch (error) {
      setQuickOperation(undefined);
      showToast.error(messageFromApiError(error, 'Failed to start operation'));
    }
  };

  const handleCopyDocumentation = useCallback(async () => {
    if (!stackDetailsQuery.data) return;

    try {
      const documentation = generateStackDocumentation(stackDetailsQuery.data);
      await copyToClipboard(documentation);
      showToast.success('Documentation copied to clipboard');
    } catch (error) {
      console.error('Failed to copy documentation:', error);
      showToast.error('Failed to copy documentation');
    }
  }, [stackDetailsQuery.data]);

  const handleDownloadDocumentation = useCallback(() => {
    if (!stackDetailsQuery.data) return;

    try {
      const documentation = generateStackDocumentation(stackDetailsQuery.data);
      downloadMarkdown(documentation, `${stackDetailsQuery.data.name}-documentation.md`);
      showToast.success('Documentation downloaded successfully');
    } catch (error) {
      console.error('Failed to download documentation:', error);
      showToast.error('Failed to download documentation');
    }
  }, [stackDetailsQuery.data]);

  return {
    advancedOperationsOpen,
    setAdvancedOperationsOpen,
    quickOperationState: { isRunning: !!quickOperation, operation: quickOperation },

    stackDetails: stackDetailsQuery.data,
    updatedAt: stackDetailsQuery.dataUpdatedAt,
    networks: networksQuery,
    volumes: volumesQuery,
    environment: environmentQuery,
    stackStats: stackStatsQuery.data,
    permissions,
    connectionStatus,

    loading: stackDetailsQuery.isLoading,
    statsLoading: stackStatsQuery.isLoading,

    isFetching:
      stackDetailsQuery.isFetching ||
      networksQuery.isFetching ||
      volumesQuery.isFetching ||
      environmentQuery.isFetching ||
      stackStatsQuery.isFetching,

    error: stackDetailsQuery.error,
    statsError: stackStatsQuery.error
      ? new Error(messageFromApiError(stackStatsQuery.error, 'The server did not answer.'))
      : null,

    handleQuickOperation,
    handleRefreshAll,
    handleCopyDocumentation,
    handleDownloadDocumentation,
    refetch: stackDetailsQuery.refetch,
  };
}
