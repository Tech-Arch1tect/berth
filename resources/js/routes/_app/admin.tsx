import { createFileRoute, Outlet } from '@tanstack/react-router';
import { AdminOnly } from '../../shared/errors/ErrorPages';
import { useAuth } from '../../shared/auth/auth-context';
import { userIsAdmin } from '../../shared/auth/roles';

function AdminShell() {
  const { user } = useAuth();
  if (!userIsAdmin(user)) {
    return <AdminOnly />;
  }
  return <Outlet />;
}

export const Route = createFileRoute('/_app/admin')({
  component: AdminShell,
});
