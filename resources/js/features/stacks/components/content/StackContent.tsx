import type { ReactNode } from 'react';
import { LockClosedIcon, MagnifyingGlassIcon } from '@heroicons/react/24/outline';
import { BackBar } from '../../../../shared/components/BackBar';
import { EmptyState } from '../../../../shared/components/EmptyState';
import { LoadError } from '../../../../shared/components/LoadError';
import { LoadingSpinner } from '../../../../shared/components/LoadingSpinner';
import { useServerStack } from '../../../../shared/contexts/ServerStackContext';
import { BackupsPanel } from '../../../backups/components/BackupsPanel';
import { FileManager } from '../../../files/components/FileManager';
import type { ImageChecks } from '../../../image-updates/imageState';
import LogViewer from '../../../logs/components/LogViewer';
import { SecretsPanel } from '../../../secrets/components/SecretsPanel';
import { VulnerabilityScanPanel } from '../../../vulnerability-scan/components/VulnerabilityScanPanel';
import type { Loadable } from '../../hooks/stackQueries';
import type { StackPage } from '../../hooks/useStackDetailsPage';
import { StackImagesTab } from '../images/StackImagesTab';
import { EnvironmentPanel } from '../panels/EnvironmentPanel';
import { OverviewPanel } from '../panels/OverviewPanel';
import { NetworkDetails, VolumeDetails } from '../panels/ResourceDetails';
import { ResourcesListPanel } from '../panels/ResourcesListPanel';
import { ServiceDetailPanel } from '../panels/ServiceDetailPanel';
import type { SidebarSelection } from '../sidebar/types';
import { StackStats } from '../StackStats';

interface StackContentProps {
  selection: SidebarSelection;
  stack: StackPage;
  imageUpdates: Loadable<ImageChecks>;
  lastChecked: string | null;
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

export function StackContent({
  selection,
  stack,
  imageUpdates,
  lastChecked,
  onSelect,
}: StackContentProps) {
  const { serverId, stackName } = useServerStack();
  const { details, networks, volumes, environment, stats, permissions } = stack;
  const services = details.data?.services ?? [];

  const selectService = (serviceName: string) => onSelect({ type: 'service', serviceName });

  const drillIn = <T extends { name: string }>(
    parent: 'overview' | 'resources',
    what: string,
    query: Loadable<T[]>,
    wanted: string,
    content: (item: T) => ReactNode
  ) => {
    const item = query.data?.find(({ name }) => name === wanted);
    return (
      <div className="flex h-full min-h-0 flex-col">
        <BackBar
          label={parent === 'overview' ? 'Overview' : 'Resources'}
          onBack={() => onSelect({ type: parent })}
        />
        <div className="min-h-0 flex-1 overflow-auto">
          <LoadError what={what.toLowerCase()} query={query} />
          {item && content(item)}
          {!item && query.data && (
            <EmptyState icon={MagnifyingGlassIcon} title={`${what} not found`} />
          )}
          {!query.data && !query.error && <LoadingSpinner text="Loading..." />}
        </div>
      </div>
    );
  };

  switch (selection.type) {
    case 'overview':
      return (
        <OverviewPanel
          stack={stack}
          imageUpdates={imageUpdates}
          lastChecked={lastChecked}
          onSelect={onSelect}
        />
      );
    case 'service':
      return drillIn(
        'overview',
        'Service',
        { ...details, data: services },
        selection.serviceName,
        (service) => (
          <ServiceDetailPanel
            key={service.name}
            service={service}
            stack={stack}
            imageUpdates={imageUpdates.data?.updates}
            onSelect={onSelect}
          />
        )
      );
    case 'resources':
      return <ResourcesListPanel networks={networks} volumes={volumes} onSelect={onSelect} />;
    case 'network':
      return drillIn('resources', 'Network', networks, selection.networkName, (network) => (
        <NetworkDetails network={network} services={services} onSelectService={selectService} />
      ));
    case 'volume':
      return drillIn('resources', 'Volume', volumes, selection.volumeName, (volume) => (
        <VolumeDetails volume={volume} onSelectService={selectService} />
      ));
    case 'environment':
      return <EnvironmentPanel environment={environment} />;
    case 'stats':
      return (
        <div className="space-y-4 p-4 sm:p-6">
          <LoadError what="statistics" query={stats} />
          {(stats.data || !stats.error) && (
            <StackStats stats={stats.data} isLoading={stats.isLoading} onSelect={selectService} />
          )}
        </div>
      );
    case 'logs':
      return allowed(permissions.canViewLogs, 'view logs', () => (
        <LogViewer containers={services.flatMap(({ containers }) => containers)} />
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
        <div className="p-4 sm:p-6">
          <StackImagesTab
            services={services}
            checks={imageUpdates}
            onSelectService={selectService}
          />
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
