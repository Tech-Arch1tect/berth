import type { ReactNode } from 'react';
import { LockClosedIcon, MagnifyingGlassIcon } from '@heroicons/react/24/outline';
import type { ImageUpdate } from '../../../../api/generated/models';
import { BackBar } from '../../../../shared/components/BackBar';
import { EmptyState } from '../../../../shared/components/EmptyState';
import { useServerStack } from '../../../../shared/contexts/ServerStackContext';
import { messageFromApiError } from '../../../../shared/utils/api-errors';
import { BackupsPanel } from '../../../backups/components';
import { FileManager } from '../../../files/components/FileManager';
import LogViewer from '../../../logs/components/LogViewer';
import { SecretsPanel } from '../../../secrets/components/SecretsPanel';
import { VulnerabilityScanPanel } from '../../../vulnerability-scan/components';
import type { StackPage } from '../../hooks/useStackDetailsPage';
import { StackImagesTab } from '../images';
import { EnvironmentPanel } from '../panels/EnvironmentPanel';
import { OverviewPanel } from '../panels/OverviewPanel';
import { NetworkDetails, VolumeDetails } from '../panels/ResourceDetails';
import { ResourcesListPanel } from '../panels/ResourcesListPanel';
import { ServiceDetailPanel } from '../panels/ServiceDetailPanel';
import { ServiceList } from '../panels/ServiceList';
import type { SidebarSelection } from '../sidebar/types';
import StackStats from '../StackStats';

interface StackContentProps {
  selection: SidebarSelection;
  stack: StackPage;
  imageUpdates?: ImageUpdate[];
  onSelect: (selection: SidebarSelection) => void;
}

const allowed = (permitted: boolean, action: string, content: () => ReactNode) =>
  permitted ? (
    content()
  ) : (
    <EmptyState
      icon={LockClosedIcon}
      variant="error"
      title="Access Denied"
      description={`You don't have permission to ${action}.`}
    />
  );

export function StackContent({ selection, stack, imageUpdates, onSelect }: StackContentProps) {
  const { serverId, stackName } = useServerStack();
  const { details, networks, volumes, environment, stats, permissions } = stack;
  const operations = permissions.canManage ? stack.operations : undefined;
  const services = details.data?.services ?? [];
  const selectService = (serviceName: string) => onSelect({ type: 'service', serviceName });

  const drillIn = <T,>(
    parent: 'services' | 'resources',
    what: string,
    item: T | undefined,
    content: (item: T) => ReactNode
  ) => (
    <div className="flex h-full min-h-0 flex-col">
      <BackBar
        label={parent === 'services' ? 'Services' : 'Resources'}
        onBack={() => onSelect({ type: parent })}
      />
      <div className="min-h-0 flex-1 overflow-auto">
        {item === undefined ? (
          <EmptyState icon={MagnifyingGlassIcon} title={`${what} not found`} />
        ) : (
          content(item)
        )}
      </div>
    </div>
  );

  switch (selection.type) {
    case 'overview':
      return (
        <OverviewPanel
          stackPath={details.data?.path ?? ''}
          composeFile={details.data?.compose_file ?? ''}
          services={services}
          networks={networks}
          volumes={volumes}
          operations={operations}
          imageUpdates={imageUpdates}
          onSelectService={selectService}
        />
      );
    case 'services':
      return (
        <ServiceList services={services} imageUpdates={imageUpdates} onSelect={selectService} />
      );
    case 'service':
      return drillIn(
        'services',
        'Service',
        services.find(({ name }) => name === selection.serviceName),
        (service) => (
          <ServiceDetailPanel
            key={service.name}
            service={service}
            operations={operations}
            canViewLogs={permissions.canViewLogs}
            imageUpdates={imageUpdates}
          />
        )
      );
    case 'resources':
      return <ResourcesListPanel networks={networks} volumes={volumes} onSelect={onSelect} />;
    case 'network':
      return drillIn(
        'resources',
        'Network',
        networks.data?.find(({ name }) => name === selection.networkName),
        (network) => <NetworkDetails network={network} />
      );
    case 'volume':
      return drillIn(
        'resources',
        'Volume',
        volumes.data?.find(({ name }) => name === selection.volumeName),
        (volume) => <VolumeDetails volume={volume} />
      );
    case 'environment':
      return drillIn('resources', 'Environment', environment, (query) => (
        <EnvironmentPanel environment={query} />
      ));
    case 'stats':
      return (
        <div className="p-6">
          <StackStats
            stats={stats.data}
            isLoading={stats.isLoading}
            error={
              stats.error
                ? new Error(messageFromApiError(stats.error, 'The server did not answer.'))
                : null
            }
          />
        </div>
      );
    case 'logs':
      return allowed(permissions.canViewLogs, 'view logs', () => (
        <LogViewer
          containers={services.flatMap(({ name, containers }) =>
            containers.map((container) => ({ name: container.name, service_name: name }))
          )}
        />
      ));
    case 'files':
      return allowed(permissions.canViewFiles, 'view files', () => (
        <FileManager canRead canWrite={permissions.canWriteFiles} />
      ));
    case 'security':
      return (
        <VulnerabilityScanPanel
          serverid={serverId}
          stackname={stackName}
          canManage={permissions.canManage}
          services={services.map(({ name }) => name)}
        />
      );
    case 'images':
      return (
        <div className="p-6">
          <StackImagesTab imageUpdates={imageUpdates} />
        </div>
      );
    case 'secrets':
      return allowed(permissions.canManageSecrets, 'manage secrets', () => (
        <SecretsPanel serverid={serverId} stackname={stackName} />
      ));
    case 'backups':
      return allowed(permissions.canViewBackups, 'view backups', () => (
        <BackupsPanel
          serverid={serverId}
          stackname={stackName}
          canManage={permissions.canManageBackups}
          canRestore={permissions.canRestoreBackups}
          canStopStack={permissions.canManage}
          canWriteFiles={permissions.canWriteFiles}
          canManageSecrets={permissions.canManageSecrets}
          canBrowseFiles={permissions.canViewFiles}
        />
      ));
  }
}
