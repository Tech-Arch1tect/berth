import React, { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { cn } from '../../../../shared/utils/cn';
import { theme } from '../../../../shared/theme';
import { Table } from '../../../../shared/components/Table';
import { Modal } from '../../../../shared/components/Modal';
import { ConfirmationModal } from '../../../../shared/components/ConfirmationModal';
import { LoadingSpinner } from '../../../../shared/components/LoadingSpinner';
import { useDocumentTitle } from '../../../../shared/hooks/useDocumentTitle';
import { formatDate } from '../../../../shared/utils/formatters';
import {
  CheckIcon,
  ClipboardDocumentIcon,
  InformationCircleIcon,
  PlusIcon,
  SignalIcon,
  TrashIcon,
} from '@heroicons/react/24/outline';
import {
  getGetApiV1AdminMonitoringTokensQueryKey,
  useDeleteApiV1AdminMonitoringTokensId,
  useGetApiV1AdminMonitoringTokens,
  usePostApiV1AdminMonitoringTokens,
} from '../../../../api/generated/monitoring/monitoring';
import type { CreatedToken, TokenInfo } from '../../../../api/generated/models';

export default function Monitoring() {
  useDocumentTitle('Monitoring');
  const queryClient = useQueryClient();

  const { data: tokensResponse, isLoading } = useGetApiV1AdminMonitoringTokens();
  const enabled = tokensResponse?.data.enabled ?? false;
  const tokens = tokensResponse?.data.tokens ?? [];

  const [showCreateModal, setShowCreateModal] = useState(false);
  const [name, setName] = useState('');
  const [createError, setCreateError] = useState<string | null>(null);
  const [created, setCreated] = useState<CreatedToken | null>(null);
  const [copied, setCopied] = useState(false);
  const [tokenToRevoke, setTokenToRevoke] = useState<TokenInfo | null>(null);
  const [revokeError, setRevokeError] = useState<string | null>(null);

  const createMutation = usePostApiV1AdminMonitoringTokens();
  const revokeMutation = useDeleteApiV1AdminMonitoringTokensId();

  const invalidateTokens = () =>
    queryClient.invalidateQueries({ queryKey: getGetApiV1AdminMonitoringTokensQueryKey() });

  const closeCreateModal = () => {
    setShowCreateModal(false);
    setName('');
    setCreateError(null);
  };

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    setCreateError(null);
    createMutation.mutate(
      { data: { name } },
      {
        onSuccess: (response) => {
          closeCreateModal();
          setCreated(response.data);
          invalidateTokens();
        },
        onError: (error) => {
          const errorData = error as { message?: string };
          setCreateError(errorData.message || 'Failed to create the token');
        },
      }
    );
  };

  const confirmRevoke = () => {
    if (!tokenToRevoke) return;
    setRevokeError(null);
    revokeMutation.mutate(
      { id: tokenToRevoke.id },
      {
        onSuccess: () => {
          invalidateTokens();
          setTokenToRevoke(null);
        },
        onError: (error) => {
          const errorData = error as { message?: string };
          setRevokeError(errorData.message || 'Failed to revoke the token');
          setTokenToRevoke(null);
        },
      }
    );
  };

  const closeCreated = () => {
    setCreated(null);
    setCopied(false);
  };

  const copyRequest = (text: string) => {
    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const tokenActions = (token: TokenInfo) => (
    <div className="flex items-center justify-end gap-2">
      <button
        type="button"
        onClick={() => setTokenToRevoke(token)}
        aria-label={`Revoke ${token.name}`}
        className={cn('inline-flex min-h-[44px] items-center text-sm', theme.buttons.danger)}
      >
        <TrashIcon className="h-4 w-4 mr-1.5" />
        Revoke
      </button>
    </div>
  );

  if (isLoading) {
    return <LoadingSpinner size="lg" text="Loading monitoring tokens..." fullScreen />;
  }

  const request = created
    ? `curl -H "Authorization: Bearer ${created.value}" ${window.location.origin}/api/v1/monitoring`
    : '';

  return (
    <div className="h-full overflow-auto">
      <div className="px-4 py-6 sm:px-6 lg:px-8">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <h1 className={cn('text-2xl font-bold sm:text-3xl', theme.text.strong)}>Monitoring</h1>
          {enabled && (
            <button
              type="button"
              onClick={() => setShowCreateModal(true)}
              className={cn('inline-flex items-center', theme.buttons.primary)}
            >
              <PlusIcon className="h-5 w-5 mr-2" />
              Create Token
            </button>
          )}
        </div>

        <p className={cn('mb-4 text-sm', theme.text.muted)}>
          Monitoring tools read server reachability, stack health, scheduled job states, image
          updates and vulnerability counts from <code>/api/v1/monitoring</code> with one of these
          tokens. The response holds names and states only. Anyone holding a token can read it for
          every server.
        </p>

        {!enabled && (
          <div
            className={cn(
              'mb-4 flex rounded-md border p-4',
              theme.intent.info.surface,
              theme.intent.info.border
            )}
          >
            <InformationCircleIcon
              className={cn('h-5 w-5 flex-shrink-0', theme.intent.info.textStrong)}
            />
            <p className={cn('ml-3 text-sm', theme.intent.info.textStrong)}>
              The monitoring endpoint is disabled by the server configuration. Set
              MONITORING_ENDPOINT_ENABLED=true on the Berth server to create tokens.
            </p>
          </div>
        )}

        {revokeError && (
          <div
            className={cn(
              'mb-4 p-4 rounded-md border',
              theme.intent.danger.surface,
              theme.intent.danger.border
            )}
          >
            <p className={cn('text-sm', theme.intent.danger.textStrong)}>{revokeError}</p>
          </div>
        )}

        <div className={theme.table.panel}>
          <Table<TokenInfo>
            data={tokens}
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
      </div>

      <Modal isOpen={showCreateModal} onClose={closeCreateModal} title="Create Token" size="md">
        <form onSubmit={handleCreate} className="space-y-4">
          <p className={cn('text-sm', theme.text.muted)}>
            Name the token after the tool that will use it, so it can be revoked on its own later.
          </p>

          {createError && (
            <div
              className={cn(
                'p-4 rounded-md border',
                theme.intent.danger.surface,
                theme.intent.danger.border
              )}
            >
              <p className={cn('text-sm', theme.intent.danger.textStrong)}>{createError}</p>
            </div>
          )}

          <div>
            <label htmlFor="monitoring-token-name" className={theme.forms.label}>
              Name
            </label>
            <input
              type="text"
              id="monitoring-token-name"
              required
              maxLength={100}
              value={name}
              onChange={(e) => setName(e.target.value)}
              className={cn('mt-1', theme.forms.input)}
            />
          </div>

          <div className="flex justify-end gap-3 pt-2">
            <button type="button" onClick={closeCreateModal} className={theme.buttons.secondary}>
              Cancel
            </button>
            <button
              type="submit"
              disabled={createMutation.isPending}
              className={cn(theme.buttons.primary, 'disabled:opacity-50')}
            >
              {createMutation.isPending ? 'Saving...' : 'Create Token'}
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        isOpen={created !== null}
        onClose={closeCreated}
        title="Token Created"
        subtitle={created?.token.name}
        size="lg"
        footer={
          <button type="button" onClick={closeCreated} className={theme.buttons.primary}>
            Done
          </button>
        }
      >
        <div className={cn(theme.intent.warning.surface, 'mb-4 rounded-lg p-4')}>
          <p className={cn('text-sm', theme.intent.warning.textStrong)}>
            <strong>Important:</strong> Copy this token now. You won't be able to see it again!
          </p>
        </div>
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
          <button
            type="button"
            onClick={() => copyRequest(request)}
            aria-label={copied ? 'Copied' : 'Copy example request to clipboard'}
            className={cn(theme.buttons.ghost, 'p-3')}
          >
            {copied ? (
              <CheckIcon className={cn('h-5 w-5', theme.text.success)} />
            ) : (
              <ClipboardDocumentIcon className={cn('h-5 w-5', theme.text.muted)} />
            )}
          </button>
        </div>
      </Modal>

      <ConfirmationModal
        isOpen={tokenToRevoke !== null}
        onClose={() => setTokenToRevoke(null)}
        onConfirm={confirmRevoke}
        title="Revoke Token"
        message={`Are you sure you want to revoke "${tokenToRevoke?.name}"? Monitoring tools using it are refused from now on. Other tokens keep working.`}
        confirmText="Revoke"
        variant="danger"
        isLoading={revokeMutation.isPending}
      />
    </div>
  );
}
