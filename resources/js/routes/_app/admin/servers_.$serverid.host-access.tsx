import { createFileRoute } from '@tanstack/react-router';
import HostAccess from '../../../features/admin/servers/pages/HostAccess';

export const Route = createFileRoute('/_app/admin/servers_/$serverid/host-access')({
  component: HostAccess,
});
