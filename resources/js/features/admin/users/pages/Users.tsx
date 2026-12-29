import { Link } from '@tanstack/react-router';
import { cn } from '../../../../shared/utils/cn';
import { theme } from '../../../../shared/theme';
import { timeValue } from '../../../../shared/utils/tableRows';
import { AdminPage } from '../../../../shared/components/AdminPage';
import { Button } from '../../../../shared/components/Button';
import { ConfirmationModal } from '../../../../shared/components/ConfirmationModal';
import { FormModal } from '../../../../shared/components/FormModal';
import { Table } from '../../../../shared/components/Table';
import { TextField } from '../../../../shared/components/TextField';
import { useDeleteConfirm } from '../../../../shared/hooks/useDeleteConfirm';
import { useFormModal } from '../../../../shared/hooks/useFormModal';
import { useAuth } from '../../../../shared/auth/auth-context';
import { UserGroupIcon, TrashIcon } from '@heroicons/react/24/outline';
import {
  useGetApiV1AdminUsers,
  postApiV1AdminUsers,
  deleteApiV1AdminUsersId,
  getGetApiV1AdminUsersQueryKey,
} from '../../../../api/generated/admin/admin';
import type { UserInfo } from '../../../../api/generated/models';

const EMPTY_FORM = {
  username: '',
  email: '',
  password: '',
  password_confirm: '',
};

export default function AdminUsers() {
  const { user: currentUser } = useAuth();
  const usersQuery = useGetApiV1AdminUsers();
  const invalidate = [getGetApiV1AdminUsersQueryKey()];

  const create = useFormModal({
    empty: EMPTY_FORM,
    save: (form) => postApiV1AdminUsers(form),
    invalidate,
    failure: 'Failed to create user',
  });
  const deletion = useDeleteConfirm<UserInfo>({
    title: 'Delete User',
    message: (user) =>
      `Are you sure you want to delete the user "${user.username}"? Their sessions and API keys will be revoked immediately. Their operation history is kept.`,
    remove: (user) => deleteApiV1AdminUsersId(user.id),
    invalidate,
    failure: 'Failed to delete user',
  });

  const formatDate = (dateString: string) => {
    return new Date(dateString).toLocaleDateString('en-GB', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });
  };

  const roleBadges = (user: UserInfo) => (
    <div className="flex flex-wrap gap-1.5">
      {(user.roles ?? []).map((role) => (
        <span key={role.id} className={cn(theme.badges.tag.base, theme.badges.tag.info)}>
          {role.name}
        </span>
      ))}
      {(!user.roles || user.roles.length === 0) && (
        <span className={cn('text-sm', theme.text.subtle)}>No roles</span>
      )}
    </div>
  );

  const totpBadge = (user: UserInfo) => (
    <span
      className={cn(
        theme.badges.tag.base,
        user.totp_enabled ? theme.badges.tag.success : theme.badges.tag.neutral
      )}
    >
      {user.totp_enabled ? '2FA enabled' : '2FA off'}
    </span>
  );

  const manageRolesLink = (user: UserInfo) => (
    <Link
      to="/admin/users/$userid/roles"
      params={{ userid: String(user.id) }}
      aria-label={`Manage roles for ${user.username}`}
      className={cn('inline-flex min-h-[44px] items-center text-sm', theme.buttons.secondary)}
    >
      Manage roles
    </Link>
  );

  const userActions = (user: UserInfo) => {
    const isSelf = user.id === currentUser?.id;
    return (
      <div className="flex items-center justify-end gap-2">
        {manageRolesLink(user)}
        <Button
          tone="danger"
          icon={TrashIcon}
          onClick={() => deletion.ask(user)}
          disabled={isSelf}
          aria-label={`Delete ${user.username}`}
          title={isSelf ? 'You cannot delete your own account' : undefined}
        >
          Delete
        </Button>
      </div>
    );
  };

  return (
    <>
      <AdminPage
        title="Users"
        action={{ label: 'Create User', onClick: create.openCreate }}
        query={usersQuery}
        error={deletion.error}
      >
        <div className={theme.table.panel}>
          <Table<UserInfo>
            data={usersQuery.data?.data?.users ?? []}
            keyExtractor={(user) => user.id.toString()}
            emptyMessage="No users found"
            emptyIcon={<UserGroupIcon className={cn('h-12 w-12 mx-auto', theme.text.info)} />}
            defaultSortKey="user"
            searchValue={(user) => `${user.username} ${user.email}`}
            searchPlaceholder="Search users by name or email"
            columns={[
              {
                key: 'user',
                header: 'User',
                sortValue: (user) => user.username,
                render: (user) => (
                  <div className="min-w-0">
                    <div className={cn('text-sm font-medium', theme.text.strong)}>
                      {user.username}
                    </div>
                    <div className={cn('text-sm', theme.text.muted)}>{user.email}</div>
                  </div>
                ),
              },
              {
                key: 'roles',
                header: 'Roles',
                render: roleBadges,
              },
              {
                key: '2fa',
                header: '2FA',
                sortValue: (user) => (user.totp_enabled ? '2FA enabled' : '2FA off'),
                render: totpBadge,
              },
              {
                key: 'last_login',
                header: 'Last Login',
                sortValue: (user) => timeValue(user.last_login_at),
                render: (user) => (
                  <span className={cn('text-sm', theme.text.muted)}>
                    {user.last_login_at ? formatDate(user.last_login_at) : 'Never'}
                  </span>
                ),
              },
              {
                key: 'joined',
                header: 'Joined',
                sortValue: (user) => timeValue(user.created_at),
                render: (user) => (
                  <span className={cn('text-sm', theme.text.muted)}>
                    {formatDate(user.created_at)}
                  </span>
                ),
              },
              {
                key: 'actions',
                header: '',
                className: 'text-right',
                render: userActions,
              },
            ]}
            renderCard={(user) => (
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className={cn('text-sm font-medium', theme.text.strong)}>{user.username}</p>
                    <p className={cn('truncate text-sm', theme.text.muted)}>{user.email}</p>
                  </div>
                  {userActions(user)}
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {roleBadges(user)}
                  {totpBadge(user)}
                </div>
                <p className={cn('text-xs', theme.text.subtle)}>
                  Last login {user.last_login_at ? formatDate(user.last_login_at) : 'never'} ·
                  Joined {formatDate(user.created_at)}
                </p>
              </div>
            )}
          />
        </div>
      </AdminPage>

      <FormModal
        {...create.modal}
        title="Create User"
        intro="Add a new user to the system. They will be able to log in with the credentials you provide."
        submitLabel="Create User"
        pendingLabel="Creating..."
      >
        <TextField label="Username" autoComplete="off" required {...create.field('username')} />
        <TextField
          label="Email"
          type="email"
          autoComplete="off"
          required
          {...create.field('email')}
        />
        <TextField
          label="Password"
          type="password"
          autoComplete="new-password"
          required
          {...create.field('password')}
        />
        <TextField
          label="Confirm Password"
          type="password"
          autoComplete="new-password"
          required
          {...create.field('password_confirm')}
        />
      </FormModal>

      <ConfirmationModal {...deletion.dialog} />
    </>
  );
}
