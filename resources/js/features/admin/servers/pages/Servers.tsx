import React, { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { Modal } from '../../../../shared/components/Modal';
import { ConfirmationModal } from '../../../../shared/components/ConfirmationModal';
import { Table } from '../../../../shared/components/Table';
import { LoadingSpinner } from '../../../../shared/components/LoadingSpinner';
import { useDocumentTitle } from '../../../../shared/hooks/useDocumentTitle';
import { cn } from '../../../../shared/utils/cn';
import { messageFromApiError } from '../../../../shared/utils/api-errors';
import { isApiError } from '../../../../api/client';
import { theme } from '../../../../shared/theme';
import { PlusIcon, ServerStackIcon } from '@heroicons/react/24/outline';
import {
  useGetApiV1AdminServers,
  usePostApiV1AdminServers,
  usePutApiV1AdminServersId,
  useDeleteApiV1AdminServersId,
  usePostApiV1AdminServersIdTest,
  getGetApiV1AdminServersQueryKey,
} from '../../../../api/generated/admin/admin';
import { useGetApiV1AdminS3Buckets } from '../../../../api/generated/s3-buckets/s3-buckets';
import type { ServerCreateRequest, ServerInfo } from '../../../../api/generated/models';
import {
  AgentAuthorityPanel,
  AgentCertificateBadge,
  AgentCertificateSection,
} from '../components/AgentCertificates';
import { BackupStorageLifecycleSection } from '../components/BackupStorageLifecycleSection';

interface ServerForm {
  name: string;
  description: string;
  host: string;
  port: number;
  skip_ssl_verification: boolean;
  access_token: string;
  is_active: boolean;
  backups_enabled: boolean;
  backup_password: string;
  s3_bucket_id: number | null;
}

const EMPTY_FORM: ServerForm = {
  name: '',
  description: '',
  host: '',
  port: 8080,
  skip_ssl_verification: false,
  access_token: '',
  is_active: true,
  backups_enabled: false,
  backup_password: '',
  s3_bucket_id: null,
};

export default function AdminServers() {
  useDocumentTitle('Servers');
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [showForm, setShowForm] = useState(false);
  const [editingServerId, setEditingServerId] = useState<number | null>(null);
  const [testingConnection, setTestingConnection] = useState<number | null>(null);
  const [deleteConfirm, setDeleteConfirm] = useState<ServerInfo | null>(null);
  const [forceDeleteConfirm, setForceDeleteConfirm] = useState<ServerInfo | null>(null);
  const [deactivateConfirm, setDeactivateConfirm] = useState<ServerInfo | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [backupStorageAssignmentChangeAllowed, setBackupStorageAssignmentChangeAllowed] =
    useState(false);
  const [resultModal, setResultModal] = useState<{
    title: string;
    message: string;
  } | null>(null);

  const { data: serversResponse, isLoading: serversLoading } = useGetApiV1AdminServers();
  const servers = serversResponse?.data?.servers ?? [];
  const {
    data: bucketsResponse,
    error: bucketsError,
    isLoading: bucketsLoading,
  } = useGetApiV1AdminS3Buckets();
  const buckets = bucketsResponse?.data ?? [];
  const bucketListUnavailable = bucketsLoading || bucketsError != null;
  const bucketListError = bucketsError
    ? messageFromApiError(bucketsError, 'Failed to load S3 buckets')
    : null;
  const editingServer = servers.find((server) => server.id === editingServerId) ?? null;

  const invalidateServers = () =>
    queryClient.invalidateQueries({ queryKey: getGetApiV1AdminServersQueryKey() });

  const createServerMutation = usePostApiV1AdminServers();
  const updateServerMutation = usePutApiV1AdminServersId();
  const deleteServerMutation = useDeleteApiV1AdminServersId();
  const testConnectionMutation = usePostApiV1AdminServersIdTest();

  const saving = createServerMutation.isPending || updateServerMutation.isPending;

  const [data, setFormData] = useState<ServerForm>(EMPTY_FORM);

  const setData = <K extends keyof ServerForm>(field: K, value: ServerForm[K]) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
  };

  const formatDate = (dateString: string) => {
    return new Date(dateString).toLocaleDateString('en-GB', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });
  };

  const openCreateForm = () => {
    setEditingServerId(null);
    setFormData(EMPTY_FORM);
    setFormError(null);
    setBackupStorageAssignmentChangeAllowed(false);
    setShowForm(true);
  };

  const openEditForm = (server: ServerInfo) => {
    setEditingServerId(server.id);
    setFormData({
      name: server.name,
      description: server.description,
      host: server.host,
      port: server.port,
      skip_ssl_verification: server.skip_ssl_verification,
      access_token: '',
      is_active: server.is_active,
      backups_enabled: server.backups_enabled,
      backup_password: '',
      s3_bucket_id: server.s3_bucket_id ?? null,
    });
    setFormError(null);
    setBackupStorageAssignmentChangeAllowed(false);
    setShowForm(true);
  };

  const closeForm = () => {
    setShowForm(false);
    setEditingServerId(null);
    setFormData(EMPTY_FORM);
    setFormError(null);
    setBackupStorageAssignmentChangeAllowed(false);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const onSuccess = () => {
      invalidateServers();
      closeForm();
    };

    const onError = (error: unknown) => {
      const errorData = error as { message?: string; error?: string };
      setFormError(errorData.message || errorData.error || 'Unknown error');
    };

    if (editingServer) {
      if (
        (editingServer.s3_bucket_id ?? null) !== data.s3_bucket_id &&
        !backupStorageAssignmentChangeAllowed
      ) {
        setFormError(
          'Backup storage cannot change until a successful current status confirms that backup history is empty.'
        );
        return;
      }
      updateServerMutation.mutate({ id: editingServer.id, data }, { onSuccess, onError });
    } else {
      const createData: ServerCreateRequest = {
        access_token: data.access_token,
        backup_password: data.backup_password,
        backups_enabled: data.backups_enabled,
        description: data.description,
        host: data.host,
        is_active: data.is_active,
        name: data.name,
        port: data.port,
        skip_ssl_verification: data.skip_ssl_verification,
      };
      createServerMutation.mutate({ data: createData }, { onSuccess, onError });
    }
  };

  const openDeleteConfirmation = (server: ServerInfo) => {
    setForceDeleteConfirm(null);
    setResultModal(null);
    setDeleteConfirm(server);
  };

  const finishDelete = () => {
    invalidateServers();
    setDeleteConfirm(null);
    setForceDeleteConfirm(null);
  };

  const confirmDelete = () => {
    if (!deleteConfirm) return;

    deleteServerMutation.mutate(
      { id: deleteConfirm.id },
      {
        onSuccess: finishDelete,
        onError: (error) => {
          if (isApiError(error) && error.status === 503) {
            setDeleteConfirm(null);
            setResultModal(null);
            setForceDeleteConfirm(deleteConfirm);
            return;
          }
          setDeleteConfirm(null);
          setForceDeleteConfirm(null);
          setResultModal({
            title: 'Delete Failed',
            message: `Failed to delete server: ${messageFromApiError(error, error instanceof Error ? error.message : 'Unknown error')}`,
          });
        },
      }
    );
  };

  const confirmForceDelete = () => {
    if (!forceDeleteConfirm) return;

    deleteServerMutation.mutate(
      { id: forceDeleteConfirm.id, params: { force: true } },
      {
        onSuccess: finishDelete,
        onError: (error) => {
          setDeleteConfirm(null);
          setForceDeleteConfirm(null);
          setResultModal({
            title: 'Force Delete Failed',
            message: `Failed to force delete server: ${messageFromApiError(error, error instanceof Error ? error.message : 'Unknown error')}`,
          });
        },
      }
    );
  };

  const handleTestConnection = (server: ServerInfo) => {
    setTestingConnection(server.id);
    testConnectionMutation.mutate(
      { id: server.id },
      {
        onSuccess: () => {
          setResultModal({
            title: 'Connection Successful',
            message: `Connected to ${server.name} (https://${server.host}:${server.port}).`,
          });
          setTestingConnection(null);
        },
        onError: (error) => {
          const errorData = error as { error?: string; details?: string };
          setResultModal({
            title: 'Connection Failed',
            message:
              'Connection failed: ' + (errorData.error || errorData.details || 'Unknown error'),
          });
          setTestingConnection(null);
        },
      }
    );
  };

  const setServerActive = (server: ServerInfo, isActive: boolean) => {
    updateServerMutation.mutate(
      {
        id: server.id,
        data: {
          name: server.name,
          description: server.description,
          host: server.host,
          port: server.port,
          skip_ssl_verification: server.skip_ssl_verification,
          is_active: isActive,
          access_token: '',
          backups_enabled: server.backups_enabled,
          backup_password: '',
        },
      },
      {
        onSuccess: () => {
          invalidateServers();
          setDeactivateConfirm(null);
        },
        onError: (error) => {
          const errorData = error as { message?: string; error?: string };
          setResultModal({
            title: 'Update Failed',
            message: `Failed to update server status: ${errorData.message || errorData.error || 'Unknown error'}`,
          });
          setDeactivateConfirm(null);
        },
      }
    );
  };

  const statusBadge = (server: ServerInfo) => (
    <span
      className={cn(
        theme.badges.tag.base,
        server.is_active ? theme.badges.tag.success : theme.badges.tag.danger
      )}
    >
      {server.is_active ? 'Active' : 'Inactive'}
    </span>
  );

  const sslBadge = (server: ServerInfo) =>
    server.skip_ssl_verification ? (
      <span className={cn(theme.badges.tag.base, theme.badges.tag.warning)}>TLS unverified</span>
    ) : null;

  const backupsBadge = (server: ServerInfo) =>
    server.backups_enabled ? (
      <span className={cn(theme.badges.tag.base, theme.badges.tag.info)}>Backups</span>
    ) : null;

  const hostText = (server: ServerInfo) => `https://${server.host}:${server.port}`;

  const actionButtons = (server: ServerInfo) => (
    <div className="flex flex-wrap justify-end gap-2 lg:flex-nowrap">
      <button
        onClick={() => openEditForm(server)}
        aria-label={`Edit server ${server.name}`}
        className={cn('inline-flex min-h-[44px] items-center text-sm', theme.buttons.secondary)}
      >
        Edit
      </button>
      <button
        onClick={() => handleTestConnection(server)}
        disabled={testingConnection === server.id}
        aria-label={`Test connection to ${server.name}`}
        className={cn(
          'inline-flex min-h-[44px] items-center text-sm disabled:opacity-50',
          theme.buttons.secondary
        )}
      >
        {testingConnection === server.id ? 'Testing...' : 'Test'}
      </button>
      <button
        onClick={() =>
          navigate({
            to: '/admin/servers/$serverid/host-access',
            params: { serverid: String(server.id) },
          })
        }
        aria-label={`Manage host access for stacks on ${server.name}`}
        className={cn('inline-flex min-h-[44px] items-center text-sm', theme.buttons.secondary)}
      >
        Host access
      </button>
      {server.is_active ? (
        <button
          onClick={() => setDeactivateConfirm(server)}
          aria-label={`Deactivate server ${server.name}`}
          className={cn('inline-flex min-h-[44px] items-center text-sm', theme.buttons.secondary)}
        >
          Deactivate
        </button>
      ) : (
        <button
          onClick={() => setServerActive(server, true)}
          disabled={updateServerMutation.isPending}
          aria-label={`Activate server ${server.name}`}
          className={cn(
            'inline-flex min-h-[44px] items-center text-sm disabled:opacity-50',
            theme.buttons.secondary
          )}
        >
          Activate
        </button>
      )}
      <button
        onClick={() => openDeleteConfirmation(server)}
        aria-label={`Delete server ${server.name}`}
        className={cn('inline-flex min-h-[44px] items-center text-sm', theme.buttons.danger)}
      >
        Delete
      </button>
    </div>
  );

  if (serversLoading) {
    return <LoadingSpinner size="lg" text="Loading servers..." fullScreen />;
  }

  return (
    <div className="h-full overflow-auto">
      <div className="px-4 py-6 sm:px-6 lg:px-8">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <h1 className={cn('text-2xl font-bold sm:text-3xl', theme.text.strong)}>Servers</h1>
          <button
            type="button"
            onClick={openCreateForm}
            className={cn('inline-flex items-center', theme.buttons.primary)}
          >
            <PlusIcon className="h-5 w-5 mr-2" />
            Add Server
          </button>
        </div>

        <AgentAuthorityPanel onError={(title, message) => setResultModal({ title, message })} />

        <div className={theme.table.panel}>
          <Table<ServerInfo>
            data={servers}
            keyExtractor={(server) => server.id.toString()}
            emptyMessage="No servers configured yet."
            emptyIcon={<ServerStackIcon className={cn('h-12 w-12 mx-auto', theme.text.info)} />}
            defaultSortKey="server"
            searchValue={(server) =>
              `${server.name} ${server.description ?? ''} ${hostText(server)}`
            }
            searchPlaceholder="Search servers by name or host"
            columns={[
              {
                key: 'server',
                header: 'Server',
                sortValue: (server) => server.name,
                render: (server) => (
                  <div className="min-w-0">
                    <div className={cn('text-sm font-medium', theme.text.strong)}>
                      {server.name}
                    </div>
                    {server.description && (
                      <div className={cn('text-sm', theme.text.subtle)}>{server.description}</div>
                    )}
                    <div className={cn('text-xs', theme.text.subtle)}>
                      Added {formatDate(server.created_at)}
                    </div>
                  </div>
                ),
              },
              {
                key: 'host',
                header: 'Host',
                sortValue: (server) => hostText(server),
                render: (server) => (
                  <div className="flex flex-wrap items-center gap-2 lg:flex-nowrap">
                    <span
                      className={cn('whitespace-nowrap text-sm font-mono', theme.text.standard)}
                    >
                      {hostText(server)}
                    </span>
                    {sslBadge(server)}
                    {backupsBadge(server)}
                    <AgentCertificateBadge server={server} />
                  </div>
                ),
              },
              {
                key: 'status',
                header: 'Status',
                sortValue: (server) => (server.is_active ? 'Active' : 'Inactive'),
                render: statusBadge,
              },
              {
                key: 'actions',
                header: '',
                className: 'text-right',
                render: actionButtons,
              },
            ]}
            renderCard={(server) => (
              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <p className={cn('text-sm font-medium', theme.text.strong)}>{server.name}</p>
                  {statusBadge(server)}
                  {sslBadge(server)}
                  {backupsBadge(server)}
                  <AgentCertificateBadge server={server} />
                </div>
                {server.description && (
                  <p className={cn('text-sm', theme.text.muted)}>{server.description}</p>
                )}
                <p className={cn('text-xs font-mono', theme.text.muted)}>{hostText(server)}</p>
                <p className={cn('text-xs', theme.text.subtle)}>
                  Added {formatDate(server.created_at)}
                </p>
                {actionButtons(server)}
              </div>
            )}
          />
        </div>
      </div>

      <Modal
        isOpen={showForm}
        onClose={closeForm}
        title={editingServer ? `Edit Server: ${editingServer.name}` : 'Add Server'}
        size="lg"
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          {formError && (
            <div
              className={cn(
                'p-4 rounded-md border',
                theme.intent.danger.surface,
                theme.intent.danger.border
              )}
            >
              <p className={cn('text-sm', theme.intent.danger.textStrong)}>{formError}</p>
            </div>
          )}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="server-name" className={theme.forms.label}>
                Name
              </label>
              <input
                type="text"
                id="server-name"
                required
                value={data.name}
                onChange={(e) => setData('name', e.target.value)}
                className={cn('mt-1', theme.forms.input)}
              />
            </div>
            <div>
              <label htmlFor="server-host" className={theme.forms.label}>
                Host
              </label>
              <input
                type="text"
                id="server-host"
                required
                value={data.host}
                onChange={(e) => setData('host', e.target.value)}
                className={cn('mt-1', theme.forms.input)}
              />
            </div>
            <div>
              <label htmlFor="server-port" className={theme.forms.label}>
                Port
              </label>
              <input
                type="number"
                id="server-port"
                required
                value={data.port}
                onChange={(e) => setData('port', parseInt(e.target.value))}
                className={cn('mt-1', theme.forms.input)}
              />
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="server-description" className={theme.forms.label}>
                Description
              </label>
              <textarea
                id="server-description"
                value={data.description}
                onChange={(e) => setData('description', e.target.value)}
                rows={3}
                className={cn('mt-1', theme.forms.textarea)}
              />
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="server-token" className={theme.forms.label}>
                Access Token{' '}
                {editingServer && (
                  <span className={cn('text-sm', theme.text.subtle)}>
                    (leave blank to keep current)
                  </span>
                )}
              </label>
              <input
                type="password"
                id="server-token"
                autoComplete="off"
                required={!editingServer}
                value={data.access_token}
                onChange={(e) => setData('access_token', e.target.value)}
                placeholder={editingServer ? 'Enter new token or leave blank' : ''}
                className={cn('mt-1', theme.forms.input)}
              />
            </div>
            <div className="sm:col-span-2">
              <div className="flex items-center">
                <input
                  type="checkbox"
                  id="server-backups-enabled"
                  checked={data.backups_enabled}
                  onChange={(e) => setData('backups_enabled', e.target.checked)}
                  className={theme.forms.checkbox}
                />
                <label
                  htmlFor="server-backups-enabled"
                  className={cn('ml-2 block text-sm', theme.text.standard)}
                >
                  Enable stack backups
                </label>
              </div>
              {data.backups_enabled && (
                <div className="mt-3">
                  <label htmlFor="server-backup-password" className={theme.forms.label}>
                    Backup encryption password{' '}
                    {editingServer && (
                      <span className={cn('text-sm', theme.text.subtle)}>
                        (leave blank to keep current)
                      </span>
                    )}
                  </label>
                  <input
                    type="password"
                    id="server-backup-password"
                    autoComplete="off"
                    required={!editingServer}
                    value={data.backup_password}
                    onChange={(e) => setData('backup_password', e.target.value)}
                    placeholder={editingServer ? 'Enter new password or leave blank' : ''}
                    className={cn('mt-1', theme.forms.input)}
                  />
                  <p className={cn('mt-2 text-sm', theme.text.subtle)}>
                    Encrypts this server's backup repositories. Existing repositories only open with
                    the password they were created with: after changing it, every backup action on
                    stacks with existing backups (new backups, restores, browsing and deletion) is
                    refused until the matching password is restored. Keep the old password safe.
                  </p>
                </div>
              )}
            </div>
            <div className="sm:col-span-2">
              <div className="flex items-center">
                <input
                  type="checkbox"
                  id="server-skip-ssl"
                  checked={data.skip_ssl_verification}
                  onChange={(e) => setData('skip_ssl_verification', e.target.checked)}
                  className={theme.forms.checkbox}
                />
                <label
                  htmlFor="server-skip-ssl"
                  className={cn('ml-2 block text-sm', theme.text.standard)}
                >
                  Skip SSL certificate verification
                </label>
              </div>
              {data.skip_ssl_verification && (
                <p className={cn('mt-2 text-sm', theme.text.warning)}>
                  Connections to this server will not verify its TLS certificate. Only use this for
                  agents with self-signed certificates on a trusted network.
                </p>
              )}
            </div>
          </div>
          {editingServer && (
            <BackupStorageLifecycleSection
              key={editingServer.id}
              active={showForm}
              bucketListUnavailable={bucketListUnavailable}
              bucketListError={bucketListError}
              server={editingServer}
              buckets={buckets}
              selectedBucketId={data.s3_bucket_id}
              onAssignmentChange={(bucketId) => setData('s3_bucket_id', bucketId)}
              onAssignmentChangeAllowed={setBackupStorageAssignmentChangeAllowed}
            />
          )}
          {editingServer && (
            <AgentCertificateSection
              server={editingServer}
              onError={(title, message) => setResultModal({ title, message })}
            />
          )}
          <div className="flex justify-end gap-3 pt-2">
            <button type="button" onClick={closeForm} className={theme.buttons.secondary}>
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className={cn(theme.buttons.primary, 'disabled:opacity-50')}
            >
              {saving ? 'Saving...' : editingServer ? 'Update Server' : 'Add Server'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmationModal
        isOpen={!!deleteConfirm}
        onClose={() => setDeleteConfirm(null)}
        onConfirm={confirmDelete}
        title="Delete Server"
        message={`Are you sure you want to delete ${deleteConfirm?.name}? This action cannot be undone.${deleteConfirm?.backups_enabled ? ' The backup encryption password stored for this server is deleted with it; any backup repositories remain on the host but cannot be opened without that password.' : ''}`}
        confirmText="Delete"
        variant="danger"
        isLoading={deleteServerMutation.isPending}
      />

      <ConfirmationModal
        isOpen={!!forceDeleteConfirm}
        onClose={() => setForceDeleteConfirm(null)}
        onConfirm={confirmForceDelete}
        title="Force Delete Server"
        message={`The agent could not verify backup history for "${forceDeleteConfirm?.name}". Backup repository data remains, but the backup encryption password will be lost. This action cannot be undone. Known backup history or a running backup reported by the agent still blocks deletion, even with force.`}
        confirmText="Force delete"
        variant="danger"
        isLoading={deleteServerMutation.isPending}
        showWarning={false}
      />

      <ConfirmationModal
        isOpen={!!deactivateConfirm}
        onClose={() => setDeactivateConfirm(null)}
        onConfirm={() => deactivateConfirm && setServerActive(deactivateConfirm, false)}
        title="Deactivate Server"
        message={`Deactivate ${deactivateConfirm?.name}? berth will stop using this server and its stacks become unavailable until it is reactivated.`}
        confirmText="Deactivate"
        variant="warning"
        isLoading={updateServerMutation.isPending}
      />

      <Modal
        isOpen={!!resultModal}
        onClose={() => setResultModal(null)}
        title={resultModal?.title ?? ''}
        size="sm"
        footer={
          <div className="flex justify-end">
            <button onClick={() => setResultModal(null)} className={theme.buttons.primary}>
              Close
            </button>
          </div>
        }
      >
        <p className={theme.text.standard}>{resultModal?.message}</p>
      </Modal>
    </div>
  );
}
