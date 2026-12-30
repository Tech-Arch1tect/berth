import { useState, useCallback } from 'react';
import { useStackDetails } from './useStackDetails';
import { useStackNetworks } from './useStackNetworks';
import { useStackVolumes } from './useStackVolumes';
import { useStackEnvironmentVariables } from './useStackEnvironmentVariables';
import { useStackStats } from './useStackStats';
import { useStackWebSocket } from './useStackWebSocket';
import { showOutcome, useOperations } from '../../operations/hooks/useOperations';
import { useStackPermissions } from './useStackPermissions';
import { showToast } from '../../../shared/utils/toast';
import { messageFromApiError } from '../../../shared/utils/api-errors';
import { OperationRequest } from '../../operations/types';
import { startingText } from '../../operations/utils/operationText';
import {
  generateStackDocumentation,
  downloadMarkdown,
  copyToClipboard,
} from '../utils/generateStackDocumentation';

export type StackTab = 'services' | 'stats';

export interface UseStackDetailsPageOptions {
  serverid: number;
  stackname: string;
}

export function useStackDetailsPage({ serverid, stackname }: UseStackDetailsPageOptions) {
  const [activeTab, setActiveTab] = useState<StackTab>('services');
  const [advancedOperationsOpen, setAdvancedOperationsOpen] = useState(false);
  const [quickOperation, setQuickOperation] = useState<string>();

  const stackDetailsQuery = useStackDetails({ serverid, stackname });
  const networksQuery = useStackNetworks({ serverid, stackname });
  const volumesQuery = useStackVolumes({ serverid, stackname });
  const environmentVariablesQuery = useStackEnvironmentVariables({ serverid, stackname });
  const stackStatsQuery = useStackStats(serverid, stackname, activeTab === 'stats');
  const { connectionStatus } = useStackWebSocket({ serverid, stackname });
  const stackPermissionsQuery = useStackPermissions({ serverid, stackname });

  const handleRefreshAll = async () => {
    const results = await Promise.all([
      stackDetailsQuery.refetch(),
      networksQuery.refetch(),
      volumesQuery.refetch(),
      environmentVariablesQuery.refetch(),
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
    setActiveTab,
    advancedOperationsOpen,
    setAdvancedOperationsOpen,
    quickOperationState: { isRunning: !!quickOperation, operation: quickOperation },

    stackDetails: stackDetailsQuery.data,
    networks: networksQuery.data,
    volumes: volumesQuery.data,
    environmentVariables: environmentVariablesQuery.data,
    stackStats: stackStatsQuery.data,
    stackPermissions: stackPermissionsQuery.data,
    connectionStatus,

    loading: stackDetailsQuery.isLoading,
    statsLoading: stackStatsQuery.isLoading,

    isFetching:
      stackDetailsQuery.isFetching ||
      networksQuery.isFetching ||
      volumesQuery.isFetching ||
      environmentVariablesQuery.isFetching ||
      stackStatsQuery.isFetching,

    error: stackDetailsQuery.error,
    statsError: stackStatsQuery.error,

    handleQuickOperation,
    handleRefreshAll,
    handleCopyDocumentation,
    handleDownloadDocumentation,
    refetch: stackDetailsQuery.refetch,
  };
}
