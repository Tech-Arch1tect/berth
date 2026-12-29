import { useState } from 'react';
import { useNavigate } from '@tanstack/react-router';
import { formatDistanceToNow } from 'date-fns';
import { KeyIcon, ShieldCheckIcon, TrashIcon } from '@heroicons/react/24/outline';
import { cn } from '../../../shared/utils/cn';
import { theme } from '../../../shared/theme';
import { timeValue } from '../../../shared/utils/tableRows';
import { AdminPage } from '../../../shared/components/AdminPage';
import { Button } from '../../../shared/components/Button';
import { ConfirmationModal } from '../../../shared/components/ConfirmationModal';
import { Table } from '../../../shared/components/Table';
import { useDeleteConfirm } from '../../../shared/hooks/useDeleteConfirm';
import {
  useGetApiV1ApiKeys,
  deleteApiV1ApiKeysId,
  getGetApiV1ApiKeysQueryKey,
} from '../../../api/generated/api-keys/api-keys';
import type { APIKeyInfo } from '../../../api/generated/models';
import { CreateApiKeyModal } from '../components/CreateApiKeyModal';

const relative = (date: string | null) =>
  date ? formatDistanceToNow(new Date(date), { addSuffix: true }) : 'Never';

export default function APIKeysIndex() {
  const navigate = useNavigate();
  const keysQuery = useGetApiV1ApiKeys();
  const [showCreate, setShowCreate] = useState(false);

  const revocation = useDeleteConfirm<APIKeyInfo>({
    title: 'Revoke API Key',
    message: (apiKey) =>
      `Are you sure you want to revoke the API key "${apiKey.name}"? Anything using it is refused from now on.`,
    confirmText: 'Revoke',
    remove: (apiKey) => deleteApiV1ApiKeysId(apiKey.id),
    invalidate: [getGetApiV1ApiKeysQueryKey()],
    failure: 'Failed to revoke the API key',
  });

  const stateBadge = (apiKey: APIKeyInfo) => (
    <span
      className={cn(
        theme.badges.tag.base,
        apiKey.is_active ? theme.badges.tag.success : theme.badges.tag.danger
      )}
    >
      {apiKey.is_active ? 'Active' : 'Inactive'}
    </span>
  );

  const actions = (apiKey: APIKeyInfo) => (
    <div className="flex items-center justify-end gap-2">
      <Button
        icon={ShieldCheckIcon}
        onClick={() =>
          navigate({ to: '/api-keys/$keyid/scopes', params: { keyid: String(apiKey.id) } })
        }
        aria-label={`Manage Scopes of ${apiKey.name}`}
      >
        Scopes
      </Button>
      <Button
        tone="danger"
        icon={TrashIcon}
        onClick={() => revocation.ask(apiKey)}
        aria-label={`Revoke ${apiKey.name}`}
      >
        Revoke
      </Button>
    </div>
  );

  const muted = cn('text-sm', theme.text.muted);

  return (
    <>
      <AdminPage
        title="API Keys"
        description="API keys provide access to your account. Keep them secure and never share them publicly. Each key is limited by the scopes you assign and cannot exceed your own permissions."
        action={{ label: 'Create API Key', onClick: () => setShowCreate(true) }}
        query={keysQuery}
        error={revocation.error}
      >
        <div className={theme.table.panel}>
          <Table<APIKeyInfo>
            data={keysQuery.data?.data ?? []}
            keyExtractor={(apiKey) => apiKey.id.toString()}
            emptyMessage="No API keys"
            emptyIcon={<KeyIcon className={cn('h-12 w-12 mx-auto', theme.text.info)} />}
            defaultSortKey="name"
            searchValue={(apiKey) => `${apiKey.name} ${apiKey.key_prefix}`}
            searchPlaceholder="Search keys by name or prefix"
            columns={[
              {
                key: 'name',
                header: 'Name',
                sortValue: (apiKey) => apiKey.name,
                render: (apiKey) => (
                  <div>
                    <div
                      className={cn(
                        'flex items-center gap-2 text-sm font-medium',
                        theme.text.strong
                      )}
                    >
                      {apiKey.name}
                      {stateBadge(apiKey)}
                    </div>
                    <div className={cn('font-mono text-xs', theme.text.muted)}>
                      {`${apiKey.key_prefix}...`}
                    </div>
                  </div>
                ),
              },
              {
                key: 'scopes',
                header: 'Scopes',
                sortValue: (apiKey) => apiKey.scope_count,
                render: (apiKey) => <span className={muted}>{apiKey.scope_count}</span>,
              },
              {
                key: 'last_used',
                header: 'Last used',
                sortValue: (apiKey) => timeValue(apiKey.last_used_at),
                render: (apiKey) => <span className={muted}>{relative(apiKey.last_used_at)}</span>,
              },
              {
                key: 'created',
                header: 'Created',
                sortValue: (apiKey) => timeValue(apiKey.created_at),
                render: (apiKey) => (
                  <div>
                    <div className={muted}>{relative(apiKey.created_at)}</div>
                    <div className={cn('text-xs', theme.text.subtle)}>
                      {apiKey.expires_at
                        ? `Expires ${relative(apiKey.expires_at)}`
                        : 'Never expires'}
                    </div>
                  </div>
                ),
              },
              { key: 'actions', header: '', className: 'text-right', render: actions },
            ]}
            renderCard={(apiKey) => (
              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <p className={cn('text-sm font-medium', theme.text.strong)}>{apiKey.name}</p>
                  <span className={cn('font-mono text-xs', theme.text.muted)}>
                    {`${apiKey.key_prefix}...`}
                  </span>
                  {stateBadge(apiKey)}
                </div>
                <p className={cn('text-xs', theme.text.subtle)}>
                  Scopes {apiKey.scope_count} · Last used {relative(apiKey.last_used_at)} · Expires{' '}
                  {relative(apiKey.expires_at)} · Created {relative(apiKey.created_at)}
                </p>
                {actions(apiKey)}
              </div>
            )}
          />
        </div>
      </AdminPage>

      <CreateApiKeyModal isOpen={showCreate} onClose={() => setShowCreate(false)} />
      <ConfirmationModal {...revocation.dialog} />
    </>
  );
}
