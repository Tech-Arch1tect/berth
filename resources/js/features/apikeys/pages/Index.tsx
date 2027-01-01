import { useState } from 'react';
import { useNavigate } from '@tanstack/react-router';
import { formatDistanceToNow } from 'date-fns';
import { KeyIcon, ShieldCheckIcon } from '@heroicons/react/24/outline';
import { deleteAction } from '../../../shared/utils/rowActions';
import { timeValue } from '../../../shared/utils/tableRows';
import { AdminPage } from '../../../shared/components/AdminPage';
import { ConfirmationModal } from '../../../shared/components/ConfirmationModal';
import { Tag } from '../../../shared/components/Details';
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

  return (
    <>
      <AdminPage
        title="API Keys"
        description="API keys provide access to your account. Keep them secure and never share them publicly. Each key is limited by the scopes you assign and cannot exceed your own permissions."
        action={{ label: 'Create API Key', onClick: () => setShowCreate(true) }}
        query={keysQuery}
        error={revocation.error}
      >
        <Table<APIKeyInfo>
          data={keysQuery.data?.data ?? []}
          keyExtractor={(apiKey) => apiKey.id.toString()}
          emptyMessage="No API keys"
          emptyIcon={KeyIcon}
          defaultSortKey="Name"
          searchPlaceholder="Search keys"
          columns={[
            {
              header: 'Name',
              value: (apiKey) => apiKey.name,
              note: (apiKey) => `${apiKey.key_prefix}...`,
            },
            {
              header: 'Status',
              value: (apiKey) => (apiKey.is_active ? 'Active' : 'Inactive'),
              render: (apiKey) => (
                <Tag tone={apiKey.is_active ? 'success' : 'danger'}>
                  {apiKey.is_active ? 'Active' : 'Inactive'}
                </Tag>
              ),
            },
            { header: 'Scopes', value: (apiKey) => apiKey.scope_count },
            {
              header: 'Last used',
              value: (apiKey) => timeValue(apiKey.last_used_at),
              render: (apiKey) => relative(apiKey.last_used_at),
            },
            {
              header: 'Created',
              value: (apiKey) => timeValue(apiKey.created_at),
              render: (apiKey) => relative(apiKey.created_at),
              note: (apiKey) =>
                apiKey.expires_at ? `Expires ${relative(apiKey.expires_at)}` : 'Never expires',
            },
          ]}
          actions={(apiKey) => [
            {
              label: 'Scopes',
              icon: ShieldCheckIcon,
              onClick: () =>
                void navigate({
                  to: '/api-keys/$keyid/scopes',
                  params: { keyid: String(apiKey.id) },
                }),
            },
            deleteAction(() => revocation.ask(apiKey), 'Revoke'),
          ]}
        />
      </AdminPage>

      <CreateApiKeyModal isOpen={showCreate} onClose={() => setShowCreate(false)} />
      <ConfirmationModal {...revocation.dialog} />
    </>
  );
}
