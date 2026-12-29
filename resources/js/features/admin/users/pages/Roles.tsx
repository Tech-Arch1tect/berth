import { useNavigate } from '@tanstack/react-router';
import { cn } from '../../../../shared/utils/cn';
import { theme } from '../../../../shared/theme';
import { AdminPage } from '../../../../shared/components/AdminPage';
import { Button } from '../../../../shared/components/Button';
import { ConfirmationModal } from '../../../../shared/components/ConfirmationModal';
import { FormModal } from '../../../../shared/components/FormModal';
import { Table } from '../../../../shared/components/Table';
import { TextAreaField, TextField } from '../../../../shared/components/TextField';
import { useDeleteConfirm } from '../../../../shared/hooks/useDeleteConfirm';
import { useFormModal } from '../../../../shared/hooks/useFormModal';
import { PencilSquareIcon, ShieldCheckIcon, TrashIcon } from '@heroicons/react/24/outline';
import {
  useGetApiV1AdminRoles,
  postApiV1AdminRoles,
  putApiV1AdminRolesId,
  deleteApiV1AdminRolesId,
  getGetApiV1AdminRolesQueryKey,
  getGetApiV1AdminUsersQueryKey,
} from '../../../../api/generated/admin/admin';
import type { RoleInfo } from '../../../../api/generated/models';

const EMPTY_FORM = { name: '', description: '' };

export default function AdminRoles() {
  const navigate = useNavigate();
  const rolesQuery = useGetApiV1AdminRoles();
  const invalidate = [getGetApiV1AdminRolesQueryKey(), getGetApiV1AdminUsersQueryKey()];

  const editor = useFormModal<typeof EMPTY_FORM, RoleInfo>({
    empty: EMPTY_FORM,
    toForm: ({ name, description }) => ({ name, description }),
    save: (form, editing) =>
      editing ? putApiV1AdminRolesId(editing.id, form) : postApiV1AdminRoles(form),
    invalidate,
    failure: 'Failed to save the role',
  });
  const deletion = useDeleteConfirm<RoleInfo>({
    title: 'Delete Role',
    message: (role) =>
      `Are you sure you want to delete the role "${role.name}"? Users assigned this role will lose the access it grants.`,
    remove: (role) => deleteApiV1AdminRolesId(role.id),
    invalidate,
    failure: 'Failed to delete the role',
  });

  const accessBadge = (role: RoleInfo) =>
    role.is_admin ? (
      <span className={cn(theme.badges.tag.base, theme.badges.tag.danger)}>
        Full access to all servers
      </span>
    ) : (
      <span className={cn(theme.badges.tag.base, theme.badges.tag.info)}>
        Pattern-based stack access
      </span>
    );

  const actionButtons = (role: RoleInfo) =>
    role.is_admin ? (
      <span className={cn('text-sm', theme.text.subtle)}>System role</span>
    ) : (
      <div className="flex flex-wrap justify-end gap-2">
        <Button
          icon={PencilSquareIcon}
          onClick={() => editor.openEdit(role)}
          aria-label={`Edit role ${role.name}`}
        >
          Edit
        </Button>
        <Button
          icon={ShieldCheckIcon}
          onClick={() =>
            navigate({
              to: '/admin/roles/$roleid/stack-permissions',
              params: { roleid: String(role.id) },
            })
          }
          aria-label={`Manage stack permissions for role ${role.name}`}
        >
          Permissions
        </Button>
        <Button
          tone="danger"
          icon={TrashIcon}
          onClick={() => deletion.ask(role)}
          aria-label={`Delete role ${role.name}`}
        >
          Delete
        </Button>
      </div>
    );

  return (
    <>
      <AdminPage
        title="Roles"
        action={{ label: 'Add Role', onClick: editor.openCreate }}
        query={rolesQuery}
        error={deletion.error}
      >
        <div className={theme.table.panel}>
          <Table<RoleInfo>
            data={rolesQuery.data?.data?.roles ?? []}
            keyExtractor={(role) => role.id.toString()}
            emptyMessage="No roles defined yet"
            emptyIcon={<ShieldCheckIcon className={cn('h-12 w-12 mx-auto', theme.text.info)} />}
            defaultSortKey="role"
            searchValue={(role) => `${role.name} ${role.description ?? ''}`}
            searchPlaceholder="Search roles by name or description"
            columns={[
              {
                key: 'role',
                header: 'Role',
                sortValue: (role) => role.name,
                render: (role) => (
                  <div className="min-w-0">
                    <div className={cn('text-sm font-medium capitalize', theme.text.strong)}>
                      {role.name}
                    </div>
                    {role.description && (
                      <div className={cn('text-sm', theme.text.muted)}>{role.description}</div>
                    )}
                  </div>
                ),
              },
              {
                key: 'access',
                header: 'Access',
                sortValue: (role) =>
                  role.is_admin ? 'Full access to all servers' : 'Pattern-based stack access',
                render: accessBadge,
              },
              {
                key: 'actions',
                header: '',
                className: 'text-right',
                render: actionButtons,
              },
            ]}
            renderCard={(role) => (
              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <p className={cn('text-sm font-medium capitalize', theme.text.strong)}>
                    {role.name}
                  </p>
                  {accessBadge(role)}
                </div>
                {role.description && (
                  <p className={cn('text-sm', theme.text.muted)}>{role.description}</p>
                )}
                {actionButtons(role)}
              </div>
            )}
          />
        </div>
      </AdminPage>

      <FormModal
        {...editor.modal}
        title={editor.editing ? `Edit Role: ${editor.editing.name}` : 'Add Role'}
        submitLabel={editor.editing ? 'Update Role' : 'Add Role'}
      >
        <TextField label="Name" required {...editor.field('name')} />
        <TextAreaField label="Description" {...editor.field('description')} />
      </FormModal>

      <ConfirmationModal {...deletion.dialog} />
    </>
  );
}
