import { useNavigate, useParams, useRouter, useSearch } from '@tanstack/react-router';
import { ArrowPathIcon, ChartBarIcon, TrashIcon } from '@heroicons/react/24/outline';
import { useGetApiV1ServersServeridMaintenanceInfo } from '../../../api/generated/maintenance/maintenance';
import { useGetApiV1ServersServerid } from '../../../api/generated/servers/servers';
import { AdminPage } from '../../../shared/components/AdminPage';
import { Breadcrumb } from '../../../shared/components/Breadcrumb';
import { Button } from '../../../shared/components/Button';
import { LoadError } from '../../../shared/components/LoadError';
import { SectionTabs } from '../../../shared/components/SectionTabs';
import { ServerPending } from '../../../shared/components/ServerPending';
import { UpdatedAgo } from '../../../shared/components/UpdatedAgo';
import { ServerNavigation } from '../../../shared/layout/ServerNavigation';
import { Cleanup } from '../components/Cleanup';
import { Overview } from '../components/Overview';
import { ResourceList } from '../components/ResourceList';
import { useMaintenancePermissions } from '../hooks/useMaintenancePermissions';
import { KINDS, parseMaintenanceSearch, type MaintenanceSearch } from '../maintenanceSearch';
import { KIND_INFO } from '../resources';

export default function Maintenance() {
  const { serverid: serverParam = '' } = useParams({ strict: false }) as { serverid?: string };
  const serverid = Number(serverParam);
  const enabled = serverid > 0;
  const router = useRouter();
  const navigate = useNavigate();
  const search = parseMaintenanceSearch(useSearch({ strict: false }));
  const serverQuery = useGetApiV1ServersServerid(serverid, { query: { enabled } });
  const server = serverQuery.data?.data?.server;
  const query = useGetApiV1ServersServeridMaintenanceInfo(serverid, {
    query: { enabled, staleTime: 5 * 60 * 1000 },
  });
  const info = query.data?.data;
  const permissions = useMaintenancePermissions({ serverid });
  const canWrite = permissions.data?.maintenance?.write === true;
  const tab = search.tab === 'cleanup' && !canWrite ? undefined : search.tab;

  const linkTo = (next: MaintenanceSearch) => ({
    to: '/servers/$serverid/maintenance' as const,
    params: { serverid: serverParam },
    search: next,
  });
  const sectionLink = (id: string) => linkTo(parseMaintenanceSearch({ tab: id }));

  if (!server) return <ServerPending query={serverQuery} />;

  return (
    <div className="flex h-full flex-col">
      <div className="px-4 pt-4 sm:px-6 lg:px-8">
        <Breadcrumb
          items={[
            { label: server.name, href: `/servers/${serverid}/stacks` },
            { label: 'Docker Maintenance' },
          ]}
        />
      </div>
      <ServerNavigation serverId={serverid} />
      <div className="min-h-0 flex-1">
        <AdminPage
          title={`Docker Maintenance - ${server.name}`}
          description={
            info && (
              <>
                <UpdatedAgo at={Date.parse(info.last_updated)} />
                {permissions.data && !canWrite && ' · Read-only'}
              </>
            )
          }
          extraActions={
            <Button
              icon={ArrowPathIcon}
              pending={query.isFetching}
              pendingLabel="Refreshing..."
              onClick={() => void query.refetch()}
            >
              Refresh
            </Button>
          }
          query={{ ...query, data: info }}
        >
          {info && (
            <div className="space-y-4">
              <LoadError what="Docker state" query={query} />
              <SectionTabs
                tabs={[
                  { id: 'overview', label: 'Overview', icon: ChartBarIcon },
                  ...KINDS.map((id) => ({
                    id,
                    label: KIND_INFO[id].label,
                    icon: KIND_INFO[id].icon,
                    badge: KIND_INFO[id].count(info),
                  })),
                  { id: 'cleanup', label: 'Cleanup', icon: TrashIcon, hidden: !canWrite },
                ]}
                activeTab={tab ?? 'overview'}
                onTabChange={(id) => void navigate(sectionLink(id))}
                getTabHref={(id) => router.buildLocation(sectionLink(id)).href}
                aria-label="Maintenance sections"
              />
              {tab === undefined && <Overview info={info} linkTo={linkTo} />}
              {tab === 'cleanup' && <Cleanup serverid={serverid} info={info} query={query} />}
              {tab && tab !== 'cleanup' && (
                <ResourceList
                  key={tab}
                  serverid={serverid}
                  kind={tab}
                  info={info}
                  search={search}
                  linkTo={linkTo}
                  onSearch={(change) =>
                    void navigate({
                      ...linkTo({ ...search, ...change }),
                      replace: true,
                      resetScroll: false,
                    })
                  }
                  canWrite={canWrite}
                />
              )}
            </div>
          )}
        </AdminPage>
      </div>
    </div>
  );
}
