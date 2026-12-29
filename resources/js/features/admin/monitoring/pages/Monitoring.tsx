import { useState } from 'react';
import { cn } from '../../../../shared/utils/cn';
import { theme } from '../../../../shared/theme';
import { AdminPage } from '../../../../shared/components/AdminPage';
import { Banner } from '../../../../shared/components/Banner';
import { Button } from '../../../../shared/components/Button';
import { ConfirmationModal } from '../../../../shared/components/ConfirmationModal';
import { CopyButton } from '../../../../shared/components/CopyButton';
import { FormModal } from '../../../../shared/components/FormModal';
import { Modal } from '../../../../shared/components/Modal';
import { Table } from '../../../../shared/components/Table';
import { TextField } from '../../../../shared/components/TextField';
import { useDeleteConfirm } from '../../../../shared/hooks/useDeleteConfirm';
import { useFormModal } from '../../../../shared/hooks/useFormModal';
import { formatDate } from '../../../../shared/utils/formatters';
import { SignalIcon, TrashIcon } from '@heroicons/react/24/outline';
import {
  getGetApiV1AdminMonitoringTokensQueryKey,
  deleteApiV1AdminMonitoringTokensId,
  useGetApiV1AdminMonitoringTokens,
  postApiV1AdminMonitoringTokens,
} from '../../../../api/generated/monitoring/monitoring';
import type { CreatedToken, TokenInfo } from '../../../../api/generated/models';

export default function Monitoring() {
  const tokensQuery = useGetApiV1AdminMonitoringTokens();
  const enabled = tokensQuery.data?.data.enabled ?? false;
  const invalidate = [getGetApiV1AdminMonitoringTokensQueryKey()];
  const [created, setCreated] = useState<CreatedToken | null>(null);

  const create = useFormModal({
    empty: { name: '' },
    save: (form) => postApiV1AdminMonitoringTokens(form),
    onSaved: (response) => setCreated(response.data),
    invalidate,
    failure: 'Failed to create the token',
  });
  const revocation = useDeleteConfirm<TokenInfo>({
    title: 'Revoke Token',
    message: (token) =>
      `Are you sure you want to revoke "${token.name}"? Monitoring tools using it are refused from now on. Other tokens keep working.`,
    confirmText: 'Revoke',
    remove: (token) => deleteApiV1AdminMonitoringTokensId(token.id),
    invalidate,
    failure: 'Failed to revoke the token',
  });

  const tokenActions = (token: TokenInfo) => (
    <div className="flex items-center justify-end gap-2">
      <Button
        tone="danger"
        icon={TrashIcon}
        onClick={() => revocation.ask(token)}
        aria-label={`Revoke ${token.name}`}
      >
        Revoke
      </Button>
    </div>
  );

  const request = created
    ? `curl -H "Authorization: Bearer ${created.value}" ${window.location.origin}/api/v1/monitoring`
    : '';

  return (
    <>
      <AdminPage
        title="Monitoring"
        description={
          <>
            Monitoring tools read server reachability, stack health, scheduled job states, image
            updates and vulnerability counts from <code>/api/v1/monitoring</code> with one of these
            tokens. The response holds names and states only. Anyone holding a token can read it for
            every server.
          </>
        }
        action={enabled ? { label: 'Create Token', onClick: create.openCreate } : undefined}
        query={tokensQuery}
        error={revocation.error}
      >
        {!enabled && (
          <Banner tone="info" className="mb-4">
            The monitoring endpoint is disabled by the server configuration. Set
            MONITORING_ENDPOINT_ENABLED=true on the Berth server to create tokens.
          </Banner>
        )}

        <div className={theme.table.panel}>
          <Table<TokenInfo>
            data={tokensQuery.data?.data.tokens ?? []}
            keyExtractor={(token) => token.id.toString()}
            emptyMessage="No monitoring tokens"
            emptyIcon={<SignalIcon className={cn('h-12 w-12 mx-auto', theme.text.info)} />}
            defaultSortKey="name"
            searchValue={(token) => `${token.name} ${token.token_prefix} ${token.created_by}`}
            searchPlaceholder="Search tokens by name, prefix or creator"
            columns={[
              {
                key: 'name',
                header: 'Name',
                sortValue: (token) => token.name,
                render: (token) => (
                  <span className={cn('text-sm font-medium', theme.text.strong)}>{token.name}</span>
                ),
              },
              {
                key: 'token_prefix',
                header: 'Token',
                sortValue: (token) => token.token_prefix,
                render: (token) => (
                  <span className={cn('font-mono text-xs', theme.text.muted)}>
                    {token.token_prefix}...
                  </span>
                ),
              },
              {
                key: 'created_at',
                header: 'Created',
                sortValue: (token) => token.created_at,
                render: (token) => (
                  <span className={cn('text-sm', theme.text.muted)}>
                    {formatDate(token.created_at)} by {token.created_by || 'unknown'}
                  </span>
                ),
              },
              {
                key: 'last_used_at',
                header: 'Last used',
                sortValue: (token) => token.last_used_at ?? '',
                render: (token) => (
                  <span className={cn('text-sm', theme.text.muted)}>
                    {token.last_used_at ? formatDate(token.last_used_at) : 'Never'}
                  </span>
                ),
              },
              {
                key: 'actions',
                header: '',
                className: 'text-right',
                render: tokenActions,
              },
            ]}
            renderCard={(token) => (
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className={cn('text-sm font-medium', theme.text.strong)}>{token.name}</p>
                    <p className={cn('truncate font-mono text-xs', theme.text.muted)}>
                      {token.token_prefix}...
                    </p>
                  </div>
                  {tokenActions(token)}
                </div>
                <p className={cn('text-xs', theme.text.subtle)}>
                  Created {formatDate(token.created_at)} by {token.created_by || 'unknown'} · Last
                  used {token.last_used_at ? formatDate(token.last_used_at) : 'never'}
                </p>
              </div>
            )}
          />
        </div>
      </AdminPage>

      <FormModal
        {...create.modal}
        title="Create Token"
        intro="Name the token after the tool that will use it, so it can be revoked on its own later."
        submitLabel="Create Token"
      >
        <TextField label="Name" required maxLength={100} {...create.field('name')} />
      </FormModal>

      <Modal
        isOpen={created !== null}
        onClose={() => setCreated(null)}
        title="Token Created"
        subtitle={created?.token.name}
        size="lg"
        closeOnOverlayClick={false}
        footer={
          <Button tone="primary" onClick={() => setCreated(null)}>
            Done
          </Button>
        }
      >
        <Banner tone="warning" className="mb-4">
          Copy this token now. It will not be shown again.
        </Banner>
        <label htmlFor="monitoring-token-request" className={cn(theme.forms.label, 'mb-2')}>
          Example request
        </label>
        <div className="flex items-start space-x-2">
          <textarea
            id="monitoring-token-request"
            value={request}
            readOnly
            rows={3}
            className={cn(theme.forms.input, theme.surface.code, 'flex-1 font-mono text-sm')}
          />
          <CopyButton text={request} label="Copy example request to clipboard" />
        </div>
      </Modal>

      <ConfirmationModal {...revocation.dialog} />
    </>
  );
}
