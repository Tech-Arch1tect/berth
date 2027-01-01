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
import { deleteAction } from '../../../../shared/utils/rowActions';
import { SignalIcon } from '@heroicons/react/24/outline';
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

        <Table<TokenInfo>
          data={tokensQuery.data?.data.tokens ?? []}
          keyExtractor={(token) => token.id.toString()}
          emptyMessage="No monitoring tokens"
          emptyIcon={SignalIcon}
          defaultSortKey="Name"
          searchPlaceholder="Search tokens"
          columns={[
            { header: 'Name', value: (token) => token.name },
            { header: 'Token', mono: true, value: (token) => `${token.token_prefix}...` },
            {
              header: 'Created',
              value: (token) => token.created_at,
              render: (token) =>
                `${formatDate(token.created_at)} by ${token.created_by || 'unknown'}`,
            },
            {
              header: 'Last used',
              value: (token) => token.last_used_at ?? '',
              render: (token) => (token.last_used_at ? formatDate(token.last_used_at) : 'Never'),
            },
          ]}
          actions={(token) => [deleteAction(() => revocation.ask(token), 'Revoke')]}
        />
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
