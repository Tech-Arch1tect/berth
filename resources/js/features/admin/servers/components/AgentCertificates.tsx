import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ArrowDownTrayIcon, ArrowPathIcon, KeyIcon } from '@heroicons/react/24/outline';
import { Banner } from '../../../../shared/components/Banner';
import { Button } from '../../../../shared/components/Button';
import { ConfirmationModal } from '../../../../shared/components/ConfirmationModal';
import { useDeleteConfirm } from '../../../../shared/hooks/useDeleteConfirm';
import { messageFromApiError } from '../../../../shared/utils/api-errors';
import { cn } from '../../../../shared/utils/cn';
import { downloadBlob } from '../../../../shared/utils/download';
import { formatDay } from '../../../../shared/utils/formatters';
import { theme } from '../../../../shared/theme';
import {
  getGetApiV1AdminAgentAuthorityQueryKey,
  getGetApiV1AdminServersQueryKey,
  postApiV1AdminAgentAuthorityClientCertificate,
  postApiV1AdminAgentAuthorityRotate,
  postApiV1AdminServersIdAgentBundle,
  useGetApiV1AdminAgentAuthority,
} from '../../../../api/generated/admin/admin';
import type { ServerInfo } from '../../../../api/generated/models';

const EXPIRY_WARNING_DAYS = 90;
const CERTIFICATE_LISTS = [
  getGetApiV1AdminAgentAuthorityQueryKey(),
  getGetApiV1AdminServersQueryKey(),
];

function daysUntil(value?: string) {
  if (!value) return null;
  return Math.floor((new Date(value).getTime() - Date.now()) / (24 * 60 * 60 * 1000));
}

function ExpiryDate({ value }: { value?: string }) {
  const remaining = daysUntil(value);
  return (
    <>
      {value && formatDay(value)}
      {remaining !== null && remaining <= EXPIRY_WARNING_DAYS && (
        <span className={cn('ml-2', theme.text[remaining < 0 ? 'danger' : 'warning'])}>
          {remaining < 0 ? 'Expired' : `Expires in ${remaining} day${remaining === 1 ? '' : 's'}`}
        </span>
      )}
    </>
  );
}

function bundleFilename(server: ServerInfo) {
  const slug = server.name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return `berth-agent-${slug || 'server'}-${server.id}-certificates.tar.gz`;
}

function useNeedsReissue(server: ServerInfo) {
  const current = useGetApiV1AdminAgentAuthority().data?.data.authority.authority_fingerprint;
  return Boolean(
    server.agent_cert_fingerprint && current && server.agent_cert_authority_fingerprint !== current
  );
}

export function AgentCertificateBadge({ server }: { server: ServerInfo }) {
  const needsReissue = useNeedsReissue(server);
  const remaining = daysUntil(server.agent_cert_expires_at);
  const badge = (tone: 'danger' | 'neutral' | 'warning', label: string) => (
    <span className={cn(theme.badges.tag.base, theme.badges.tag[tone])}>{label}</span>
  );

  if (needsReissue) return badge('danger', 'Reissue required');
  if (!server.agent_cert_fingerprint) return badge('neutral', 'No certificate');
  if (remaining === null || remaining > EXPIRY_WARNING_DAYS) return null;
  return badge('warning', remaining < 0 ? 'Certificate expired' : 'Certificate expiring');
}

export function AgentAuthorityPanel() {
  const queryClient = useQueryClient();
  const authority = useGetApiV1AdminAgentAuthority().data?.data.authority;

  const rotation = useDeleteConfirm<true>({
    title: 'Rotate Certificate Authority',
    message: () =>
      'Replace the certificate authority and its key. Every certificate it has issued stops being trusted, so berth cannot reach any agent until you install a new bundle on each one. Use this if the authority is nearing expiry or its key may have been exposed.',
    confirmText: 'Rotate',
    remove: () => postApiV1AdminAgentAuthorityRotate(),
    invalidate: CERTIFICATE_LISTS,
    failure: 'Failed to rotate the certificate authority',
  });
  const reissue = useMutation({
    mutationFn: () => postApiV1AdminAgentAuthorityClientCertificate(),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: getGetApiV1AdminAgentAuthorityQueryKey() }),
  });

  if (!authority?.exists) return null;

  const stale = authority.agents_needing_reissue;
  const error = reissue.error
    ? messageFromApiError(reissue.error, 'Failed to reissue the client certificate')
    : rotation.error;

  return (
    <div className={cn('mb-6 space-y-2 rounded-lg border p-4', theme.table.panel)}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <h2 className={cn('text-sm font-semibold', theme.text.strong)}>Agent certificates</h2>
          <p className={cn('text-sm', theme.text.muted)}>
            Agents trust this authority. It signs the certificate berth presents to them and the
            certificate each agent presents back.
          </p>
          <p className={cn('text-xs', theme.text.subtle)}>
            Authority expires <ExpiryDate value={authority.authority_expires_at} />
          </p>
          <p className={cn('text-xs', theme.text.subtle)}>
            berth's certificate expires <ExpiryDate value={authority.client_expires_at} />
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            icon={ArrowPathIcon}
            onClick={() => {
              rotation.clearError();
              reissue.mutate();
            }}
            pending={reissue.isPending}
            pendingLabel="Reissuing..."
          >
            Reissue berth certificate
          </Button>
          <Button
            tone="danger"
            icon={KeyIcon}
            onClick={() => {
              reissue.reset();
              rotation.ask(true);
            }}
          >
            Rotate authority
          </Button>
        </div>
      </div>

      {error && <Banner tone="danger">{error}</Banner>}

      {stale > 0 && (
        <p className={cn('text-sm', theme.text.danger)}>
          {stale === 1
            ? '1 agent still holds a certificate from a previous authority. berth cannot reach it until a new bundle is installed on it.'
            : `${stale} agents still hold certificates from a previous authority. berth cannot reach them until a new bundle is installed on each one.`}
        </p>
      )}

      <p className={cn('text-xs', theme.text.subtle)}>
        Agents trust the authority rather than berth's certificate, so reissuing that certificate
        does not require reinstalling anything on them. Rotating the authority replaces its key and
        does.
      </p>

      <ConfirmationModal {...rotation.dialog} />
    </div>
  );
}

export function AgentCertificateSection({ server }: { server: ServerInfo }) {
  const queryClient = useQueryClient();
  const needsReissue = useNeedsReissue(server);
  const issued = Boolean(server.agent_cert_fingerprint);

  const issue = useMutation({
    mutationFn: () => postApiV1AdminServersIdAgentBundle(server.id),
    onSuccess: (bundle) => {
      downloadBlob(bundle, bundleFilename(server));
      CERTIFICATE_LISTS.forEach((queryKey) => void queryClient.invalidateQueries({ queryKey }));
    },
  });

  return (
    <section className={cn('space-y-2', theme.containers.inset)}>
      <h3 className={cn('text-base font-medium', theme.text.strong)}>Agent certificate</h3>
      {issued ? (
        <>
          <p className={cn('break-all font-mono text-xs', theme.text.muted)}>
            {server.agent_cert_fingerprint?.slice(0, 16)}
          </p>
          <p className={cn('text-xs', theme.text.subtle)}>
            Issued {server.agent_cert_issued_at && formatDay(server.agent_cert_issued_at)}, expires{' '}
            <ExpiryDate value={server.agent_cert_expires_at} />
          </p>
        </>
      ) : (
        <p className={cn('text-sm', theme.text.muted)}>
          No certificate has been issued for this agent yet.
        </p>
      )}
      {needsReissue && (
        <p className={cn('text-sm', theme.text.danger)}>
          Issued by a previous authority, so berth no longer trusts it. Issue a new bundle and
          install it on this agent.
        </p>
      )}

      <Button
        icon={ArrowDownTrayIcon}
        onClick={() => issue.mutate()}
        pending={issue.isPending}
        pendingLabel="Issuing..."
      >
        {issued ? 'Reissue bundle' : 'Issue bundle'}
      </Button>
      {issue.error && (
        <Banner tone="danger">
          {messageFromApiError(issue.error, 'Failed to issue the certificate bundle')}
        </Banner>
      )}

      <p className={cn('text-sm', theme.text.subtle)}>
        Downloads agent.crt, agent.key and ca.crt for this agent. Place them in the agent's ssl
        directory alongside its existing files. The key is only offered once: if it is lost, issue
        the bundle again.
        {issued &&
          !needsReissue &&
          ' Issuing a new bundle stops the current certificate being accepted, so this agent is unreachable until the new files are installed on it.'}
      </p>
    </section>
  );
}
