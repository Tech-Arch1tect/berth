import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import {
  PencilSquareIcon,
  PowerIcon,
  ServerStackIcon,
  ShieldCheckIcon,
  SignalIcon,
  TrashIcon,
} from '@heroicons/react/24/outline';
import { AdminPage } from '../../../../shared/components/AdminPage';
import { Banner } from '../../../../shared/components/Banner';
import { Button } from '../../../../shared/components/Button';
import { ConfirmationModal } from '../../../../shared/components/ConfirmationModal';
import { FormModal } from '../../../../shared/components/FormModal';
import { Table } from '../../../../shared/components/Table';
import { CheckboxField, TextAreaField, TextField } from '../../../../shared/components/TextField';
import { useDeleteConfirm } from '../../../../shared/hooks/useDeleteConfirm';
import { useFormModal } from '../../../../shared/hooks/useFormModal';
import { cn } from '../../../../shared/utils/cn';
import { messageFromApiError } from '../../../../shared/utils/api-errors';
import { formatDay } from '../../../../shared/utils/formatters';
import { isApiError } from '../../../../api/client';
import { theme } from '../../../../shared/theme';
import {
  deleteApiV1AdminServersId,
  getGetApiV1AdminServersQueryKey,
  postApiV1AdminServers,
  postApiV1AdminServersIdTest,
  putApiV1AdminServersId,
  useGetApiV1AdminServers,
} from '../../../../api/generated/admin/admin';
import type { ServerInfo } from '../../../../api/generated/models';
import {
  AgentAuthorityPanel,
  AgentCertificateBadge,
  AgentCertificateSection,
} from '../components/AgentCertificates';
import { BackupStorageLifecycleSection } from '../components/BackupStorageLifecycleSection';

const EMPTY_FORM = {
  name: '',
  description: '',
  host: '',
  port: '8080',
  skip_ssl_verification: false,
  access_token: '',
  is_active: true,
  backups_enabled: false,
  backup_password: '',
  s3_bucket_id: null as number | null,
};

const keepingSecrets = (server: ServerInfo) => ({
  name: server.name,
  description: server.description,
  host: server.host,
  port: server.port,
  skip_ssl_verification: server.skip_ssl_verification,
  access_token: '',
  is_active: server.is_active,
  backups_enabled: server.backups_enabled,
  backup_password: '',
});

const address = (server: ServerInfo) => `https://${server.host}:${server.port}`;

export default function AdminServers() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const serversQuery = useGetApiV1AdminServers();
  const servers = serversQuery.data?.data.servers ?? [];
  const invalidate = [getGetApiV1AdminServersQueryKey()];
  const [deactivating, setDeactivating] = useState<ServerInfo | null>(null);

  const editor = useFormModal<typeof EMPTY_FORM, ServerInfo>({
    empty: EMPTY_FORM,
    toForm: (server) => ({
      ...keepingSecrets(server),
      port: String(server.port),
      s3_bucket_id: server.s3_bucket_id ?? null,
    }),
    save: ({ s3_bucket_id, port, ...form }, server) => {
      const request = { ...form, port: Number(port) };
      return server
        ? putApiV1AdminServersId(server.id, { ...request, s3_bucket_id })
        : postApiV1AdminServers(request);
    },
    invalidate,
    failure: 'Failed to save the server',
  });
  const editing = servers.find(({ id }) => id === editor.editing?.id) ?? editor.editing;
  const bucket = editor.field('s3_bucket_id');

  const forcedDeletion = useDeleteConfirm<ServerInfo>({
    title: 'Force Delete Server',
    message: (server) =>
      `The agent could not verify backup history for "${server.name}". Backup repository data remains, but the backup encryption password will be lost. This action cannot be undone. Known backup history or a running backup reported by the agent still blocks deletion, even with force.`,
    confirmText: 'Force delete',
    remove: (server) => deleteApiV1AdminServersId(server.id, { force: true }),
    invalidate,
    failure: 'Failed to force delete the server',
  });
  const deletion = useDeleteConfirm<ServerInfo>({
    title: 'Delete Server',
    message: (server) =>
      `Are you sure you want to delete ${server.name}?${server.backups_enabled ? ' The backup encryption password stored for this server is deleted with it; any backup repositories remain on the host but cannot be opened without that password.' : ''}`,
    remove: async (server) => {
      try {
        await deleteApiV1AdminServersId(server.id);
      } catch (error) {
        if (!isApiError(error) || error.status !== 503) throw error;
        forcedDeletion.ask(server);
      }
    },
    invalidate,
    failure: 'Failed to delete the server',
  });
  const test = useMutation({
    mutationFn: (server: ServerInfo) => postApiV1AdminServersIdTest(server.id),
  });
  const activation = useMutation({
    mutationFn: ({ server, is_active }: { server: ServerInfo; is_active: boolean }) =>
      putApiV1AdminServersId(server.id, { ...keepingSecrets(server), is_active }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: invalidate[0] }),
    onSettled: () => setDeactivating(null),
  });

  const startAction = (action: () => void) => () => {
    test.reset();
    activation.reset();
    deletion.clearError();
    forcedDeletion.clearError();
    action();
  };
  const actionError = () => {
    if (test.error) return messageFromApiError(test.error, 'The connection test failed');
    if (activation.error) {
      return messageFromApiError(activation.error, 'Failed to change the server status');
    }
    return deletion.error ?? forcedDeletion.error;
  };

  const statusBadge = (server: ServerInfo) => (
    <span
      className={cn(
        theme.badges.tag.base,
        theme.badges.tag[server.is_active ? 'success' : 'danger']
      )}
    >
      {server.is_active ? 'Active' : 'Inactive'}
    </span>
  );

  const detailBadges = (server: ServerInfo) => (
    <>
      {server.skip_ssl_verification && (
        <span className={cn(theme.badges.tag.base, theme.badges.tag.warning)}>TLS unverified</span>
      )}
      {server.backups_enabled && (
        <span className={cn(theme.badges.tag.base, theme.badges.tag.info)}>Backups</span>
      )}
      <AgentCertificateBadge server={server} />
    </>
  );

  const actionButtons = (server: ServerInfo) => (
    <div className="flex flex-wrap justify-end gap-2 lg:min-w-[18.5rem]">
      <Button
        icon={ShieldCheckIcon}
        onClick={() =>
          navigate({
            to: '/admin/servers/$serverid/host-access',
            params: { serverid: String(server.id) },
          })
        }
        aria-label={`Manage host access for stacks on ${server.name}`}
      >
        Host access
      </Button>
      <Button
        icon={PowerIcon}
        onClick={startAction(() =>
          server.is_active
            ? setDeactivating(server)
            : activation.mutate({ server, is_active: true })
        )}
        disabled={activation.isPending}
        aria-label={`${server.is_active ? 'Deactivate' : 'Activate'} server ${server.name}`}
      >
        {server.is_active ? 'Deactivate' : 'Activate'}
      </Button>
      <Button
        icon={PencilSquareIcon}
        onClick={startAction(() => editor.openEdit(server))}
        aria-label={`Edit server ${server.name}`}
      >
        Edit
      </Button>
      <Button
        icon={SignalIcon}
        onClick={startAction(() => test.mutate(server))}
        disabled={test.isPending}
        pending={test.isPending && test.variables.id === server.id}
        pendingLabel="Testing..."
        aria-label={`Test connection to ${server.name}`}
      >
        Test
      </Button>
      <Button
        tone="danger"
        icon={TrashIcon}
        onClick={startAction(() => deletion.ask(server))}
        aria-label={`Delete server ${server.name}`}
      >
        Delete
      </Button>
    </div>
  );

  return (
    <>
      <AdminPage
        title="Servers"
        action={{ label: 'Add Server', onClick: startAction(editor.openCreate) }}
        query={serversQuery}
        error={actionError()}
      >
        {test.isSuccess && (
          <Banner tone="success" className="mb-4">
            {`Connected to ${test.variables.name} (${address(test.variables)}).`}
          </Banner>
        )}

        <AgentAuthorityPanel />

        <div className={theme.table.panel}>
          <Table<ServerInfo>
            data={servers}
            keyExtractor={(server) => server.id.toString()}
            emptyMessage="No servers configured yet."
            emptyIcon={<ServerStackIcon className={cn('h-12 w-12 mx-auto', theme.text.info)} />}
            defaultSortKey="server"
            searchValue={(server) => `${server.name} ${server.description} ${address(server)}`}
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
                      <div
                        className={cn('text-sm whitespace-normal wrap-anywhere', theme.text.subtle)}
                      >
                        {server.description}
                      </div>
                    )}
                    <div className={cn('text-xs', theme.text.subtle)}>
                      Added {formatDay(server.created_at)}
                    </div>
                  </div>
                ),
              },
              {
                key: 'host',
                header: 'Host',
                sortValue: address,
                render: (server) => (
                  <div className="space-y-1.5">
                    <div className={cn('font-mono text-sm', theme.text.standard)}>
                      {address(server)}
                    </div>
                    <div className="flex flex-wrap gap-2">{detailBadges(server)}</div>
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
                  {detailBadges(server)}
                </div>
                {server.description && (
                  <p className={cn('text-sm', theme.text.muted)}>{server.description}</p>
                )}
                <p className={cn('text-xs font-mono', theme.text.muted)}>{address(server)}</p>
                <p className={cn('text-xs', theme.text.subtle)}>
                  Added {formatDay(server.created_at)}
                </p>
                {actionButtons(server)}
              </div>
            )}
          />
        </div>
      </AdminPage>

      <FormModal
        {...editor.modal}
        title={editing ? `Edit Server: ${editing.name}` : 'Add Server'}
        size="lg"
        submitLabel={editing ? 'Update Server' : 'Add Server'}
      >
        <TextField label="Name" required {...editor.field('name')} />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <TextField label="Host" required {...editor.field('host')} />
          <TextField label="Port" type="number" required {...editor.field('port')} />
        </div>
        <TextAreaField label="Description" {...editor.field('description')} />
        <TextField
          label="Access Token"
          type="password"
          autoComplete="off"
          required={!editing}
          hint={editing ? 'Leave blank to keep the stored token.' : undefined}
          {...editor.field('access_token')}
        />
        <CheckboxField label="Enable stack backups" {...editor.field('backups_enabled')} />
        {editor.form.backups_enabled && (
          <TextField
            label="Backup encryption password"
            type="password"
            autoComplete="off"
            required={!editing}
            hint={`${editing ? 'Leave blank to keep the stored password. ' : ''}Encrypts this server's backup repositories. Existing repositories only open with the password they were created with: after changing it, every backup action on stacks with existing backups (new backups, restores, browsing and deletion) is refused until the matching password is restored. Keep the old password safe.`}
            {...editor.field('backup_password')}
          />
        )}
        <CheckboxField
          label="Skip SSL certificate verification"
          {...editor.field('skip_ssl_verification')}
        />
        {editor.form.skip_ssl_verification && (
          <Banner tone="warning">
            Connections to this server will not verify its TLS certificate. Only use this for agents
            with self-signed certificates on a trusted network.
          </Banner>
        )}
        {editing && (
          <>
            <BackupStorageLifecycleSection
              server={editing}
              value={bucket.value}
              onChange={bucket.onChange}
            />
            <AgentCertificateSection server={editing} />
          </>
        )}
      </FormModal>

      <ConfirmationModal {...deletion.dialog} />
      <ConfirmationModal {...forcedDeletion.dialog} showWarning={false} />
      <ConfirmationModal
        isOpen={deactivating !== null}
        onClose={() => setDeactivating(null)}
        onConfirm={() =>
          deactivating && activation.mutate({ server: deactivating, is_active: false })
        }
        title="Deactivate Server"
        message={`Deactivate ${deactivating?.name}? berth will stop using this server and its stacks become unavailable until it is reactivated.`}
        confirmText="Deactivate"
        variant="warning"
        isLoading={activation.isPending}
      />
    </>
  );
}
