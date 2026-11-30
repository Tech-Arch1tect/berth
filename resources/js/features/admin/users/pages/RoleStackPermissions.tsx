import { useParams } from '@tanstack/react-router';
import { useQueryClient } from '@tanstack/react-query';
import { Breadcrumb } from '../../../../shared/components/Breadcrumb';
import { EmptyState } from '../../../../shared/components/EmptyState';
import { LoadingSpinner } from '../../../../shared/components/LoadingSpinner';
import { PermissionScopeEditor } from '../../../../shared/components/PermissionScopeEditor';
import { useDocumentTitle } from '../../../../shared/hooks/useDocumentTitle';
import { cn } from '../../../../shared/utils/cn';
import { theme } from '../../../../shared/theme';
import { messageFromApiError } from '../../../../shared/utils/api-errors';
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
  useDocumentTitle('Stack Permissions');
  const queryClient = useQueryClient();
  const params = useParams({ strict: false }) as { roleid?: string };
  const roleid = Number(params.roleid);

  const query = useGetApiV1AdminRolesRoleIdStackPermissions(roleid, {
    query: { enabled: Number.isFinite(roleid) && roleid > 0 },
  });
  const replaceRules = usePutApiV1AdminRolesRoleIdStackPermissions();

  if (query.isLoading) {
    return <LoadingSpinner size="lg" text="Loading role..." fullScreen />;
  }

  const data = query.data?.data;
  const role = data?.role;

  const renderEditor = () => {
    if (!data || !role) {
      return (
        <EmptyState
          title="Stack permissions could not be loaded"
          description={messageFromApiError(query.error, 'The role could not be loaded.')}
          variant="error"
        />
      );
    }

    const permissions = data.permissions.filter((permission) => !permission.is_api_key_only);
    const nameById = new Map(
      data.permissions.map((permission) => [permission.id, permission.name])
    );
    const idByName = new Map(permissions.map((permission) => [permission.name, permission.id]));
    const savedEntries: ScopeEntry[] = data.permissionRules.map((rule) => ({
      serverId: rule.server_id,
      stackPattern: rule.stack_pattern,
      permission: nameById.get(rule.permission_id) ?? `permission #${rule.permission_id}`,
    }));

    const save = async (entries: ScopeEntry[]) => {
      await replaceRules.mutateAsync({
        roleId: role.id,
        data: {
          rules: entries.map((entry) => ({
            server_id: entry.serverId ?? 0,
            permission_id: idByName.get(entry.permission) ?? 0,
            stack_pattern: entry.stackPattern,
          })),
        },
      });
      await queryClient.invalidateQueries({
        queryKey: getGetApiV1AdminRolesRoleIdStackPermissionsQueryKey(roleid),
      });
    };

    return (
      <PermissionScopeEditor
        savedEntries={savedEntries}
        permissions={permissions.map(({ name, description }) => ({ name, description }))}
        servers={data.servers.map(({ id, name }) => ({ id, name }))}
        allowAllServers={false}
        presets={ROLE_PRESETS}
        denialReason={() => null}
        onSave={save}
        emptyDescription="Members of this role cannot see any stacks yet. Add a scope to grant permissions on a server."
      />
    );
  };

  return (
    <div className="h-full overflow-auto">
      <div className="max-w-5xl mx-auto px-4 py-6 sm:px-6 lg:px-8">
        <Breadcrumb
          homeHref="/admin/roles"
          items={[{ label: 'Roles', href: '/admin/roles' }, { label: role?.name ?? 'Role' }]}
        />

        <div className="mb-6">
          <h1 className={cn('text-2xl font-bold sm:text-3xl', theme.text.strong)}>
            Stack Permissions
          </h1>
          {role && (
            <p className={cn('mt-1 text-sm', theme.text.subtle)}>
              Each card grants the <strong>{role.name}</strong> role permissions on one server, for
              stacks matching its pattern.
            </p>
          )}
        </div>

        {renderEditor()}

        <div
          className={cn(
            'mt-6 rounded-lg p-4 border',
            theme.intent.info.surface,
            theme.intent.info.border
          )}
        >
          <h3 className={cn('text-sm font-medium mb-2', theme.intent.info.textStrong)}>
            Pattern Examples
          </h3>
          <div
            className={cn('flex flex-wrap gap-x-4 gap-y-1 text-xs', theme.intent.info.textMuted)}
          >
            {PATTERN_EXAMPLES.map(([pattern, meaning]) => (
              <span key={pattern}>
                <code className={cn('px-1 rounded', theme.surface.code)}>{pattern}</code> {meaning}
              </span>
            ))}
          </div>
          <p className={cn('mt-2 text-xs', theme.intent.info.textMuted)}>
            Pattern matching is case-insensitive.
          </p>
        </div>
      </div>
    </div>
  );
}
