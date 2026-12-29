import { useParams } from '@tanstack/react-router';
import { useQueryClient } from '@tanstack/react-query';
import { AdminPage } from '../../../shared/components/AdminPage';
import { PermissionScopeEditor } from '../../../shared/components/PermissionScopeEditor';
import type { ServerOption } from '../../../shared/components/PermissionScopeEditor';
import type { ScopeEntry } from '../../../shared/utils/permissionScopes';
import {
  useGetApiV1ApiKeysIdScopes,
  useGetApiV1ApiKeysGrantablePermissions,
  usePutApiV1ApiKeysIdScopes,
  getGetApiV1ApiKeysIdScopesQueryKey,
  getGetApiV1ApiKeysQueryKey,
} from '../../../api/generated/api-keys/api-keys';
import {
  API_KEY_PRESETS,
  addScopeRequestFromEntry,
  apiKeyDenialReason,
  isAdminPermission,
  scopeEntryFromInfo,
} from '../scopeGrants';

export default function APIKeyScopesPage() {
  const queryClient = useQueryClient();
  const params = useParams({ strict: false }) as { keyid?: string };
  const apiKeyId = Number(params.keyid);

  const scopesQuery = useGetApiV1ApiKeysIdScopes(apiKeyId, {
    query: { enabled: Number.isFinite(apiKeyId) && apiKeyId > 0 },
  });
  const grantableQuery = useGetApiV1ApiKeysGrantablePermissions();
  const replaceScopes = usePutApiV1ApiKeysIdScopes();

  const scopes = scopesQuery.data?.data;
  const grantable = grantableQuery.data?.data;

  const renderEditor = () => {
    if (!scopes || !grantable) return null;

    const savedEntries = scopes.map(scopeEntryFromInfo);
    const servers: ServerOption[] = grantable.servers.map((server) => ({
      id: server.server_id,
      name: server.server_name,
    }));
    for (const scope of scopes) {
      if (scope.server_id && !servers.some((server) => server.id === scope.server_id)) {
        servers.push({
          id: scope.server_id,
          name: scope.server_name || `Server #${scope.server_id}`,
        });
      }
    }

    const adminPermissions = grantable.permissions.filter((permission) =>
      isAdminPermission(permission.name)
    );
    const showAccountWide =
      adminPermissions.some((permission) => grantable.all_servers.includes(permission.name)) ||
      savedEntries.some((entry) => isAdminPermission(entry.permission));

    const save = async (entries: ScopeEntry[]) => {
      await replaceScopes.mutateAsync({
        id: apiKeyId,
        data: { scopes: entries.map(addScopeRequestFromEntry) },
      });
      void queryClient.invalidateQueries({ queryKey: getGetApiV1ApiKeysQueryKey(), exact: true });
      await queryClient.invalidateQueries({
        queryKey: getGetApiV1ApiKeysIdScopesQueryKey(apiKeyId),
      });
    };

    return (
      <PermissionScopeEditor
        savedEntries={savedEntries}
        permissions={grantable.permissions.filter(
          (permission) => !isAdminPermission(permission.name)
        )}
        accountWidePermissions={showAccountWide ? adminPermissions : []}
        servers={servers}
        allowAllServers
        presets={API_KEY_PRESETS}
        denialReason={apiKeyDenialReason(grantable)}
        onSave={save}
        emptyDescription="This key cannot do anything yet. Add a scope to choose servers, stacks and permissions."
      />
    );
  };

  return (
    <AdminPage
      title="API Key Scopes"
      breadcrumb={[{ label: 'API Keys', href: '/api-keys' }, { label: 'Scopes' }]}
      description="Each card grants permissions on one server, or all servers, for stacks matching its pattern. A key never exceeds your own account's permissions."
      query={{
        isLoading: scopesQuery.isLoading || grantableQuery.isLoading,
        error: scopesQuery.error ?? grantableQuery.error,
        data: scopes && grantable,
        refetch: () => Promise.all([scopesQuery.refetch(), grantableQuery.refetch()]),
      }}
    >
      <div className="max-w-5xl">{renderEditor()}</div>
    </AdminPage>
  );
}
