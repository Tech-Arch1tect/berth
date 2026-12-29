import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useParams } from '@tanstack/react-router';
import { cn } from '../../../../shared/utils/cn';
import { theme } from '../../../../shared/theme';
import { AdminPage } from '../../../../shared/components/AdminPage';
import { Button } from '../../../../shared/components/Button';
import { ConfirmationModal } from '../../../../shared/components/ConfirmationModal';
import { useDeleteConfirm } from '../../../../shared/hooks/useDeleteConfirm';
import { messageFromApiError } from '../../../../shared/utils/api-errors';
import { CheckCircleIcon } from '@heroicons/react/24/outline';
import {
  useGetApiV1AdminUsersIdRoles,
  postApiV1AdminUsersAssignRole,
  postApiV1AdminUsersRevokeRole,
  getGetApiV1AdminUsersIdRolesQueryKey,
  getGetApiV1AdminUsersQueryKey,
} from '../../../../api/generated/admin/admin';
import type { RoleInfo } from '../../../../api/generated/models';

export default function UserRoles() {
  const queryClient = useQueryClient();
  const params = useParams({ strict: false }) as { userid?: string };
  const userid = Number(params.userid);
  const invalidate = [
    getGetApiV1AdminUsersIdRolesQueryKey(userid),
    getGetApiV1AdminUsersQueryKey(),
  ];

  const rolesQuery = useGetApiV1AdminUsersIdRoles(userid, {
    query: { enabled: Number.isFinite(userid) && userid > 0 },
  });
  const user = rolesQuery.data?.data?.user;
  const allRoles = rolesQuery.data?.data?.all_roles ?? [];
  const assignedRoleIds = (user?.roles ?? []).map((role) => role.id);

  const assignment = useMutation({
    mutationFn: (role: RoleInfo) =>
      postApiV1AdminUsersAssignRole({ user_id: userid, role_id: role.id }),
    onSuccess: () =>
      invalidate.forEach((queryKey) => void queryClient.invalidateQueries({ queryKey })),
  });
  const removal = useDeleteConfirm<RoleInfo>({
    title: 'Remove Role',
    message: (role) =>
      `Remove the role "${role.name}" from ${user?.username}? They will lose the access this role grants.`,
    confirmText: 'Remove',
    remove: (role) => postApiV1AdminUsersRevokeRole({ user_id: userid, role_id: role.id }),
    invalidate,
    failure: 'Failed to remove the role',
  });

  const processing = assignment.isPending || removal.dialog.isLoading;

  return (
    <>
      <AdminPage
        title="User Roles"
        breadcrumb={[{ label: 'Users', href: '/admin/users' }, { label: user?.username ?? 'User' }]}
        description={user && `Roles assigned to ${user.username} (${user.email})`}
        query={rolesQuery}
        error={
          assignment.error
            ? messageFromApiError(assignment.error, 'Failed to assign the role')
            : removal.error
        }
      >
        <div className={cn(theme.surface.panel, 'max-w-3xl overflow-hidden rounded-md shadow')}>
          <ul className="divide-y divide-slate-200 dark:divide-slate-700">
            {allRoles.map((role) => {
              const assigned = assignedRoleIds.includes(role.id);
              return (
                <li key={role.id} className="px-4 py-4 sm:px-6">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className={cn('text-sm font-medium capitalize', theme.text.strong)}>
                          {role.name}
                        </h3>
                        {assigned && (
                          <span
                            className={cn(
                              theme.badges.tag.base,
                              theme.badges.tag.success,
                              'inline-flex items-center gap-1'
                            )}
                          >
                            <CheckCircleIcon className="h-3.5 w-3.5" />
                            Assigned
                          </span>
                        )}
                      </div>
                      {role.description && (
                        <p className={cn('mt-0.5 text-sm', theme.text.subtle)}>
                          {role.description}
                        </p>
                      )}
                    </div>
                    {assigned ? (
                      <Button
                        tone="danger"
                        onClick={() => {
                          assignment.reset();
                          removal.ask(role);
                        }}
                        disabled={processing}
                        aria-label={`Remove role ${role.name} from ${user?.username}`}
                      >
                        Remove
                      </Button>
                    ) : (
                      <Button
                        onClick={() => assignment.mutate(role)}
                        disabled={processing}
                        aria-label={`Assign role ${role.name} to ${user?.username}`}
                      >
                        Assign
                      </Button>
                    )}
                  </div>
                </li>
              );
            })}
            {allRoles.length === 0 && (
              <li className={cn('px-4 py-4 text-sm sm:px-6', theme.text.subtle)}>
                No roles defined
              </li>
            )}
          </ul>
        </div>
      </AdminPage>

      <ConfirmationModal {...removal.dialog} showWarning={false} />
    </>
  );
}
