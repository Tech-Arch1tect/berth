import { useGetApiV1Servers } from '../../../api/generated/servers/servers';
import { useDocumentTitle } from '../../../shared/hooks/useDocumentTitle';
import { StackList } from '../components/StackList';

export default function Stacks() {
  useDocumentTitle('All Stacks');
  const servers = useGetApiV1Servers();
  return (
    <StackList
      title="All Stacks"
      scope="all"
      servers={servers.data?.data?.servers ?? []}
      loadingServers={servers.isLoading}
      serversError={servers}
    />
  );
}
