import { useNavigate } from '@tanstack/react-router';
import { theme } from '../../../../shared/theme';
import { AdminPage } from '../../../../shared/components/AdminPage';
import { ConfirmationModal } from '../../../../shared/components/ConfirmationModal';
import { Tag } from '../../../../shared/components/Details';
import { FormModal } from '../../../../shared/components/FormModal';
import { Table } from '../../../../shared/components/Table';
import { TextAreaField, TextField } from '../../../../shared/components/TextField';
import { useDeleteConfirm } from '../../../../shared/hooks/useDeleteConfirm';
import { useFormModal } from '../../../../shared/hooks/useFormModal';
import { deleteAction, editAction } from '../../../../shared/utils/rowActions';
import { ShieldCheckIcon } from '@heroicons/react/24/outline';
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

const access = (role: RoleInfo) =>
  role.is_admin ? 'Full access to all servers' : 'Pattern-based stack access';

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

  return (
    <>
      <AdminPage
        title="Roles"
        action={{ label: 'Add Role', onClick: editor.openCreate }}
        query={rolesQuery}
        error={deletion.error}
      >
        <Table<RoleInfo>
          data={rolesQuery.data?.data?.roles ?? []}
          keyExtractor={(role) => role.id.toString()}
          emptyMessage="No roles defined yet"
          emptyIcon={ShieldCheckIcon}
          defaultSortKey="Role"
          searchPlaceholder="Search roles"
          columns={[
            {
              header: 'Role',
              value: (role) => role.name,
              render: (role) => <span className="capitalize">{role.name}</span>,
              note: (role) => role.description,
            },
            {
              header: 'Access',
              value: access,
              render: (role) => <Tag tone={role.is_admin ? 'danger' : 'info'}>{access(role)}</Tag>,
            },
          ]}
          actions={(role) =>
            role.is_admin
              ? [
                  <span key="system" className={theme.text.subtle}>
                    System role
                  </span>,
                ]
              : [
                  editAction(() => editor.openEdit(role)),
                  {
                    label: 'Permissions',
                    icon: ShieldCheckIcon,
                    onClick: () =>
                      void navigate({
                        to: '/admin/roles/$roleid/stack-permissions',
                        params: { roleid: String(role.id) },
                      }),
                  },
                  deleteAction(() => deletion.ask(role)),
                ]
          }
        />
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
