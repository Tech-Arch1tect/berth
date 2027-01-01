import { Link } from '@tanstack/react-router';
import { cn } from '../../../../shared/utils/cn';
import { theme } from '../../../../shared/theme';
import { formatDay } from '../../../../shared/utils/formatters';
import { timeValue } from '../../../../shared/utils/tableRows';
import { deleteAction } from '../../../../shared/utils/rowActions';
import { AdminPage } from '../../../../shared/components/AdminPage';
import { ConfirmationModal } from '../../../../shared/components/ConfirmationModal';
import { Tag } from '../../../../shared/components/Details';
import { FormModal } from '../../../../shared/components/FormModal';
import { Table } from '../../../../shared/components/Table';
import { TextField } from '../../../../shared/components/TextField';
import { useDeleteConfirm } from '../../../../shared/hooks/useDeleteConfirm';
import { useFormModal } from '../../../../shared/hooks/useFormModal';
import { useAuth } from '../../../../shared/auth/auth-context';
import { UserGroupIcon } from '@heroicons/react/24/outline';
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

  return (
    <>
      <AdminPage
        title="Users"
        action={{ label: 'Create User', onClick: create.openCreate }}
        query={usersQuery}
        error={deletion.error}
      >
        <Table<UserInfo>
          data={usersQuery.data?.data?.users ?? []}
          keyExtractor={(user) => user.id.toString()}
          emptyMessage="No users found"
          emptyIcon={UserGroupIcon}
          defaultSortKey="User"
          searchPlaceholder="Search users"
          columns={[
            { header: 'User', value: (user) => user.username, note: (user) => user.email },
            {
              header: 'Roles',
              render: ({ roles }) =>
                roles?.length ? (
                  <span className="flex flex-wrap gap-1.5">
                    {roles.map((role) => (
                      <Tag key={role.id} tone="info">
                        {role.name}
                      </Tag>
                    ))}
                  </span>
                ) : (
                  'No roles'
                ),
            },
            {
              header: '2FA',
              value: (user) => (user.totp_enabled ? '2FA enabled' : '2FA off'),
              render: (user) => (
                <Tag tone={user.totp_enabled ? 'success' : 'neutral'}>
                  {user.totp_enabled ? '2FA enabled' : '2FA off'}
                </Tag>
              ),
            },
            {
              header: 'Last Login',
              value: (user) => timeValue(user.last_login_at),
              render: (user) => (user.last_login_at ? formatDay(user.last_login_at) : 'Never'),
            },
            {
              header: 'Joined',
              value: (user) => timeValue(user.created_at),
              render: (user) => formatDay(user.created_at),
            },
          ]}
          actions={(user) => {
            const isSelf = user.id === currentUser?.id;
            return [
              <Link
                key="roles"
                to="/admin/users/$userid/roles"
                params={{ userid: String(user.id) }}
                aria-label={`Manage roles for ${user.username}`}
                className={cn('min-h-[44px]', theme.buttons.secondary)}
              >
                Manage roles
              </Link>,
              {
                ...deleteAction(() => deletion.ask(user)),
                disabled: isSelf,
                title: isSelf ? 'You cannot delete your own account' : undefined,
              },
            ];
          }}
        />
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
