import { useParams } from '@tanstack/react-router';
import { useGetApiV1ServersServerid } from '../../../api/generated/servers/servers';
import { Breadcrumb } from '../../../shared/components/Breadcrumb';
import { ServerPending } from '../../../shared/components/ServerPending';
import { useDocumentTitle } from '../../../shared/hooks/useDocumentTitle';
import { ServerNavigation } from '../../../shared/layout/ServerNavigation';
import { CreateStack } from '../components/CreateStack';
import { StackList } from '../components/StackList';
import { useCanCreateStack } from '../hooks/stackQueries';

export default function ServerStacks() {
  const serverid = Number(useParams({ strict: false }).serverid);
  const serverQuery = useGetApiV1ServersServerid(serverid, { query: { enabled: serverid > 0 } });
  const { data: canCreate = false } = useCanCreateStack(serverid);
  const server = serverQuery.data?.data?.server;
  useDocumentTitle(server ? `${server.name} - Stacks` : 'Stacks');

  if (!server) return <ServerPending query={serverQuery} />;

  return (
    <div className="flex h-full flex-col">
      <div className="shrink-0 px-4 pt-4 sm:px-6 lg:px-8">
        <Breadcrumb
          items={[
            { label: server.name, href: `/servers/${serverid}/stacks` },
            { label: 'Docker Stacks' },
          ]}
        />
      </div>
      <ServerNavigation serverId={serverid} className="shrink-0" />
      <div className="min-h-0 flex-1">
        <StackList
          title={`${server.name} - Docker Stacks`}
          scope="one"
          servers={[server]}
          actions={canCreate && <CreateStack serverid={serverid} />}
        />
      </div>
    </div>
  );
}
