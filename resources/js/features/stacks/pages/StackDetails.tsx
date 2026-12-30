import { useState } from 'react';
import { getRouteApi, useLocation, useRouter } from '@tanstack/react-router';
import {
  ArchiveBoxIcon,
  ChartBarIcon,
  CircleStackIcon,
  DocumentTextIcon,
  ExclamationTriangleIcon,
  FolderIcon,
  KeyIcon,
  ShieldExclamationIcon,
  Square2StackIcon,
  ViewColumnsIcon,
} from '@heroicons/react/24/outline';
import { useGetApiV1ServersServerid } from '../../../api/generated/servers/servers';
import type { StackSection } from '../../../routes/_app/servers.$serverid.stacks_.$stackname';
import { useAuth } from '../../../shared/auth/auth-context';
import { userIsAdmin } from '../../../shared/auth/roles';
import { EmptyState } from '../../../shared/components/EmptyState';
import { LoadError } from '../../../shared/components/LoadError';
import { LoadingSpinner } from '../../../shared/components/LoadingSpinner';
import { SectionTabs } from '../../../shared/components/SectionTabs';
import { ServerPending } from '../../../shared/components/ServerPending';
import type { Tab } from '../../../shared/components/Tabs';
import { ServerStackProvider } from '../../../shared/contexts/ServerStackContext';
import { useDocumentTitle } from '../../../shared/hooks/useDocumentTitle';
import { messageFromApiError } from '../../../shared/utils/api-errors';
import { ComposeEditorModal } from '../../compose-editor/components/ComposeEditorModal';
import { ImageUpdateBanner } from '../../image-updates/components/ImageUpdateBanner';
import { useStackImageUpdates } from '../../image-updates/hooks/useStackImageUpdates';
import { AdvancedOperationsModal } from '../../operations/components/AdvancedOperationsModal';
import { StackContent } from '../components/content/StackContent';
import type { SidebarSelection } from '../components/sidebar/types';
import { StackStatusBar } from '../components/statusbar/StackStatusBar';
import { StackToolbar } from '../components/toolbar/StackToolbar';
import { useStackDetailsPage } from '../hooks/useStackDetailsPage';

const route = getRouteApi('/_app/servers/$serverid/stacks_/$stackname');

const PARENT_SECTION: Partial<Record<SidebarSelection['type'], StackSection>> = {
  service: 'overview',
  network: 'resources',
  volume: 'resources',
  environment: 'resources',
};

const MEASURE_EVERY: Partial<Record<StackSection, number>> = { overview: 10_000, stats: 1000 };
const MEASURE_SERVICE_EVERY = 3000;

const sectionOf = ({ type }: SidebarSelection) => PARENT_SECTION[type] ?? (type as StackSection);

const searchFor = (section: StackSection, service?: string) => ({
  tab: section === 'overview' ? undefined : section,
  service,
});

export default function StackDetails() {
  const { serverid: serverParam, stackname } = route.useParams();
  const serverid = Number(serverParam);
  const { tab = 'overview', service } = route.useSearch();
  const navigate = route.useNavigate();
  const router = useRouter();
  const href = useLocation({ select: (location) => location.href });
  const isAdmin = userIsAdmin(useAuth().user);
  const serverQuery = useGetApiV1ServersServerid(serverid, { query: { enabled: serverid > 0 } });
  const server = serverQuery.data?.data?.server;
  useDocumentTitle(server ? `${server.name} - ${stackname}` : stackname);

  const stack = useStackDetailsPage({
    serverid,
    stackname,
    measureEvery: service ? MEASURE_SERVICE_EVERY : MEASURE_EVERY[tab],
  });
  const {
    query: imageUpdates,
    updates,
    lastChecked,
  } = useStackImageUpdates({
    serverid,
    stackname,
  });
  const [open, setOpen] = useState<'operations' | 'compose' | null>(null);
  const [drillIn, setDrillIn] = useState<{ href: string; selection: SidebarSelection }>();
  const addressed: SidebarSelection = service
    ? { type: 'service', serviceName: service }
    : { type: tab };
  const selection = drillIn?.href === href ? drillIn.selection : addressed;

  const getTabHref = (id: string) =>
    router.buildLocation({
      to: '/servers/$serverid/stacks/$stackname',
      params: { serverid: serverParam, stackname },
      search: searchFor(id as StackSection),
    }).href;

  const select = (next: SidebarSelection) => {
    const section = sectionOf(next);
    if (section === 'overview') {
      const serviceName = next.type === 'service' ? next.serviceName : undefined;
      setDrillIn(undefined);
      void navigate({ search: searchFor(section, serviceName), resetScroll: false });
      return;
    }
    setDrillIn({ href: section === tab ? href : getTabHref(section), selection: next });
    if (section !== tab) void navigate({ search: searchFor(section), resetScroll: false });
  };

  if (!server) return <ServerPending query={serverQuery} />;

  const { details, permissions } = stack;
  if (details.isLoading) return <LoadingSpinner size="lg" text="Loading stack details..." />;
  if (!details.data) {
    return (
      <EmptyState
        icon={ExclamationTriangleIcon}
        title="Error loading stack details"
        description={messageFromApiError(details.error, 'Unable to connect to the Docker stack.')}
        variant="error"
        size="lg"
        action={{ label: 'Try Again', onClick: () => void details.refetch() }}
        secondaryAction={
          isAdmin
            ? {
                label: 'Review host access',
                onClick: () =>
                  void navigate({
                    to: '/admin/servers/$serverid/host-access',
                    params: { serverid: serverParam },
                  }),
              }
            : undefined
        }
      />
    );
  }

  const services = details.data.services ?? [];
  const sections: (Tab & { id: StackSection })[] = [
    { id: 'overview', label: 'Overview', icon: ViewColumnsIcon },
    { id: 'logs', label: 'Logs', icon: DocumentTextIcon, disabled: !permissions.canViewLogs },
    { id: 'files', label: 'Files', icon: FolderIcon, disabled: !permissions.canViewFiles },
    { id: 'secrets', label: 'Secrets', icon: KeyIcon, disabled: !permissions.canManageSecrets },
    { id: 'stats', label: 'Stats', icon: ChartBarIcon },
    { id: 'security', label: 'Security', icon: ShieldExclamationIcon },
    { id: 'images', label: 'Images', icon: Square2StackIcon },
    {
      id: 'backups',
      label: 'Backups',
      icon: ArchiveBoxIcon,
      disabled: !permissions.canViewBackups,
    },
    { id: 'resources', label: 'Resources', icon: CircleStackIcon },
  ];

  return (
    <ServerStackProvider serverId={serverid} stackName={stackname} serverName={server.name}>
      <div className="flex h-full flex-col">
        <ImageUpdateBanner
          updates={updates}
          lastChecked={lastChecked}
          onViewDetails={() => select({ type: 'images' })}
        />
        <LoadError what="stack" query={details} />
        <div className="shrink-0 border-b border-zinc-200 dark:border-zinc-800">
          <StackToolbar
            stack={stack}
            showStackActions={selection.type !== 'service'}
            onAdvancedOperations={() => setOpen('operations')}
            onOpenComposeEditor={() => setOpen('compose')}
          />
        </div>
        <SectionTabs
          tabs={sections}
          activeTab={tab}
          onTabChange={(id) => select({ type: id as StackSection })}
          getTabHref={getTabHref}
          aria-label="Stack sections"
        />
        <div className="min-h-0 flex-1 overflow-auto bg-white dark:bg-zinc-900">
          <StackContent
            selection={selection}
            stack={stack}
            imageUpdates={imageUpdates}
            lastChecked={lastChecked}
            onSelect={select}
          />
        </div>
        <StackStatusBar stack={stack} />
      </div>

      {open === 'operations' && (
        <AdvancedOperationsModal
          services={services.map(({ name }) => name)}
          onClose={() => setOpen(null)}
        />
      )}
      <ComposeEditorModal
        isOpen={open === 'compose'}
        onClose={() => setOpen(null)}
        serverId={serverid}
        stackName={stackname}
        composeFile={details.data.compose_file || 'compose.yaml'}
        canManageSecrets={permissions.canManageSecrets}
      />
    </ServerStackProvider>
  );
}
