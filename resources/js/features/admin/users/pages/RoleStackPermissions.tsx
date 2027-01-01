import { useParams } from '@tanstack/react-router';
import { useQueryClient } from '@tanstack/react-query';
import { AdminPage } from '../../../../shared/components/AdminPage';
import { Banner } from '../../../../shared/components/Banner';
import { PermissionScopeEditor } from '../../../../shared/components/PermissionScopeEditor';
import { OPERATOR_PRESET, READ_ONLY_PRESET } from '../../../../shared/utils/permissionScopes';
import type { ScopeEntry } from '../../../../shared/utils/permissionScopes';
import {
  useGetApiV1AdminRolesRoleIdStackPermissions,
  usePutApiV1AdminRolesRoleIdStackPermissions,
  getGetApiV1AdminRolesRoleIdStackPermissionsQueryKey,
} from '../../../../api/generated/admin/admin';

const ROLE_PRESETS = [READ_ONLY_PRESET, OPERATOR_PRESET];
const PATTERN_EXAMPLES = [
  ['*', 'All stacks'],
  ['*dev*', 'Contains "dev"'],
  ['app*', 'Starts with "app"'],
  ['*-staging', 'Ends with "-staging"'],
  ['*dev*test*', 'Contains "dev" then "test"'],
];

export default function RoleStackPermissions() {
  const queryClient = useQueryClient();
  const params = useParams({ strict: false }) as { roleid?: string };
  const roleId = Number(params.roleid);

  const query = useGetApiV1AdminRolesRoleIdStackPermissions(roleId, {
    query: { enabled: Number.isFinite(roleId) && roleId > 0 },
  });
  const replaceRules = usePutApiV1AdminRolesRoleIdStackPermissions();

  const data = query.data?.data;
  const permissions = data?.permissions ?? [];
  const offered = permissions.filter((permission) => !permission.is_api_key_only);

  const save = async (entries: ScopeEntry[]) => {
    await replaceRules.mutateAsync({
      roleId,
      data: {
        rules: entries.map((entry) => ({
          server_id: entry.serverId ?? 0,
          permission_id: offered.find(({ name }) => name === entry.permission)?.id ?? 0,
          stack_pattern: entry.stackPattern,
        })),
      },
    });
    await queryClient.invalidateQueries({
      queryKey: getGetApiV1AdminRolesRoleIdStackPermissionsQueryKey(roleId),
    });
  };

  return (
    <AdminPage
      title="Stack Permissions"
      breadcrumb={[{ label: 'Roles', href: '/admin/roles' }, { label: data?.role.name ?? 'Role' }]}
      description={
        data && (
          <>
            Each card grants the <strong>{data.role.name}</strong> role permissions on one server,
            for stacks matching its pattern.
          </>
        )
      }
      query={query}
    >
      <div className="max-w-5xl space-y-6">
        {data && (
          <PermissionScopeEditor
            savedEntries={data.permissionRules.map((rule) => ({
              serverId: rule.server_id,
              stackPattern: rule.stack_pattern,
              permission:
                permissions.find(({ id }) => id === rule.permission_id)?.name ??
                `permission #${rule.permission_id}`,
            }))}
            permissions={offered}
            servers={data.servers}
            allowAllServers={false}
            presets={ROLE_PRESETS}
            denialReason={() => null}
            onSave={save}
            emptyDescription="Members of this role cannot see any stacks yet. Add a scope to grant permissions on a server."
          />
        )}
        <Banner tone="info">
          <h3 className="mb-2 font-medium">Pattern Examples</h3>
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs">
            {PATTERN_EXAMPLES.map(([pattern, meaning]) => (
              <span key={pattern}>
                <code className="rounded px-1 surface-code">{pattern}</code> {meaning}
              </span>
            ))}
          </div>
          <p className="mt-2 text-xs">Pattern matching is case-insensitive.</p>
        </Banner>
      </div>
    </AdminPage>
  );
}
