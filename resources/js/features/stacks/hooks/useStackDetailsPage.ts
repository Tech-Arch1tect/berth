import { useState } from 'react';
import {
  PERM_BACKUPS_MANAGE,
  PERM_BACKUPS_READ,
  PERM_BACKUPS_RESTORE,
  PERM_FILES_READ,
  PERM_FILES_WRITE,
  PERM_LOGS_READ,
  PERM_SECRETS_MANAGE,
  PERM_STACKS_MANAGE,
} from '../../../shared/constants/permissions';
import { messageFromApiError } from '../../../shared/utils/api-errors';
import { copyToClipboard } from '../../../shared/utils/clipboard';
import { downloadBlob } from '../../../shared/utils/download';
import { showToast } from '../../../shared/utils/toast';
import { showOutcome, useOperations } from '../../operations/hooks/useOperations';
import { startingText } from '../../operations/utils/operationText';
import type { QuickOperations } from '../components/QuickActions';
import { generateStackDocumentation } from '../utils/generateStackDocumentation';
import {
  useStackEnvironment,
  useStackNetworks,
  useStackPermissions,
  useStackStats,
  useStackVolumes,
} from './stackQueries';
import { useStackDetails } from './useStackDetails';
import { useStackWebSocket } from './useStackWebSocket';

interface UseStackDetailsPageOptions {
  serverid: number;
  stackname: string;
  measureEvery?: number | false;
}

export function useStackDetailsPage({
  serverid,
  stackname,
  measureEvery = false,
}: UseStackDetailsPageOptions) {
  const [running, setRunning] = useState<QuickOperations['running']>();
  const details = useStackDetails({ serverid, stackname });
  const networks = useStackNetworks(serverid, stackname);
  const volumes = useStackVolumes(serverid, stackname);
  const environment = useStackEnvironment(serverid, stackname);
  const stats = useStackStats(serverid, stackname, measureEvery);
  const { connectionStatus } = useStackWebSocket({ serverid, stackname });
  const { data: granted = [] } = useStackPermissions(serverid, stackname);

  const refresh = async () => {
    const results = await Promise.all([
      details.refetch(),
      networks.refetch(),
      volumes.refetch(),
      environment.refetch(),
    ]);
    if (results.some((result) => result.isError)) showToast.error('Some data failed to refresh');
  };

  const { startOperation } = useOperations({
    serverid,
    stackname,
    onFinished: (outcome) => {
      setRunning(undefined);
      showOutcome(outcome);
      void refresh();
    },
  });

  const run = async (command: string, service?: string) => {
    setRunning({ command, service });
    showToast.info(startingText(command, service ?? `stack ${stackname}`));
    try {
      await startOperation({ command, options: [], services: service ? [service] : [] });
    } catch (error) {
      setRunning(undefined);
      showToast.error(messageFromApiError(error, 'Failed to start operation'));
    }
  };

  const documentation = () => (details.data ? generateStackDocumentation(details.data) : '');

  return {
    details,
    networks,
    volumes,
    environment,
    stats,
    connectionStatus,
    isFetching: [details, networks, volumes, environment].some((query) => query.isFetching),
    permissions: {
      canManage: granted.includes(PERM_STACKS_MANAGE),
      canViewLogs: granted.includes(PERM_LOGS_READ),
      canViewFiles: granted.includes(PERM_FILES_READ),
      canWriteFiles: granted.includes(PERM_FILES_WRITE),
      canViewBackups: granted.includes(PERM_BACKUPS_READ),
      canManageBackups: granted.includes(PERM_BACKUPS_MANAGE),
      canRestoreBackups: granted.includes(PERM_BACKUPS_RESTORE),
      canManageSecrets: granted.includes(PERM_SECRETS_MANAGE),
    },
    operations: { running, run } satisfies QuickOperations,
    refresh,
    copyDocumentation: async () => {
      if (await copyToClipboard(documentation())) {
        showToast.success('Documentation copied to clipboard');
      }
    },
    downloadDocumentation: () => {
      downloadBlob(
        new Blob([documentation()], { type: 'text/markdown' }),
        `${stackname}-documentation.md`
      );
      showToast.success('Documentation downloaded successfully');
    },
  };
}

export type StackPage = ReturnType<typeof useStackDetailsPage>;
