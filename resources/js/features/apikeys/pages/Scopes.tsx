import { useParams } from '@tanstack/react-router';
import { useQueryClient } from '@tanstack/react-query';
import { useDocumentTitle } from '../../../shared/hooks/useDocumentTitle';
import { cn } from '../../../shared/utils/cn';
import { theme } from '../../../shared/theme';
import { Breadcrumb } from '../../../shared/components/Breadcrumb';
import { EmptyState } from '../../../shared/components/EmptyState';
import { LoadingSpinner } from '../../../shared/components/LoadingSpinner';
import { PermissionScopeEditor } from '../../../shared/components/PermissionScopeEditor';
import type { ServerOption } from '../../../shared/components/PermissionScopeEditor';
import type { ScopeEntry } from '../../../shared/utils/permissionScopes';
import {
  useGetApiV1ApiKeysIdScopes,
  useGetApiV1ApiKeysGrantablePermissions,
  usePutApiV1ApiKeysIdScopes,
  getGetApiV1ApiKeysIdScopesQueryKey,
} from '../../../api/generated/api-keys/api-keys';
import {
  API_KEY_PRESETS,
  addScopeRequestFromEntry,
  apiKeyDenialReason,
  isAdminPermission,
  scopeEntryFromInfo,
} from '../scopeGrants';

export default function APIKeyScopesPage() {
  useDocumentTitle('API Key Scopes');
  const queryClient = useQueryClient();
  const params = useParams({ strict: false }) as { keyid?: string };
  const apiKeyId = Number(params.keyid);

  const scopesQuery = useGetApiV1ApiKeysIdScopes(apiKeyId, {
    query: { enabled: Number.isFinite(apiKeyId) && apiKeyId > 0 },
  });
  const grantableQuery = useGetApiV1ApiKeysGrantablePermissions();
  const replaceScopes = usePutApiV1ApiKeysIdScopes();

  if (scopesQuery.isLoading || grantableQuery.isLoading) {
    return <LoadingSpinner size="lg" text="Loading scopes..." fullScreen />;
  }

  const scopes = scopesQuery.data?.data;
  const grantable = grantableQuery.data?.data;

  const renderEditor = () => {
    if (!scopes || !grantable) {
      return (
        <EmptyState
          title="Scopes could not be loaded"
          description="The API key may have been revoked, or the server could not be reached."
          variant="error"
        />
      );
    }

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
    <div className="h-full overflow-auto">
      <div className="max-w-5xl mx-auto px-4 py-6 sm:px-6 lg:px-8">
        <Breadcrumb
          homeHref="/api-keys"
          items={[{ label: 'API Keys', href: '/api-keys' }, { label: 'Scopes' }]}
        />

        <div className="mb-6">
          <h1 className={cn('text-2xl font-bold sm:text-3xl', theme.text.strong)}>
            API Key Scopes
          </h1>
          <p className={cn('mt-1 text-sm', theme.text.subtle)}>
            Each card grants permissions on one server, or all servers, for stacks matching its
            pattern. A key never exceeds your own account's permissions.
          </p>
        </div>

        {renderEditor()}
      </div>
    </div>
  );
}
