import { useState } from 'react';
import { useParams } from '@tanstack/react-router';
import { useQueryClient } from '@tanstack/react-query';
import { PencilSquareIcon, ShieldCheckIcon } from '@heroicons/react/24/outline';
import { Breadcrumb } from '../../../../shared/components/Breadcrumb';
import { EmptyState } from '../../../../shared/components/EmptyState';
import { LoadingSpinner } from '../../../../shared/components/LoadingSpinner';
import { Table } from '../../../../shared/components/Table';
import { useDocumentTitle } from '../../../../shared/hooks/useDocumentTitle';
import { cn } from '../../../../shared/utils/cn';
import { theme } from '../../../../shared/theme';
import { messageFromApiError } from '../../../../shared/utils/api-errors';
import {
  getGetApiV1AdminServersServeridComposeGrantsQueryKey,
  getGetApiV1AdminServersServeridStacksStacknameComposeGrantsQueryKey,
  useGetApiV1AdminServersServeridComposeGrants,
} from '../../../../api/generated/compose-grants/compose-grants';
import { useGetApiV1ServersServerid } from '../../../../api/generated/servers/servers';
import type { StackStatus } from '../../../../api/generated/models';
import { ComposeGrantsModal } from '../components/ComposeGrantsModal';
import { GRANT_TYPES, grantedKinds, stackPolicyState } from '../composeGrants';

const STATE_BADGES = {
  allowed: { label: 'Allowed', tone: theme.badges.tag.success },
  refused: { label: 'Refused', tone: theme.badges.tag.danger },
  unreadable: { label: 'Cannot load', tone: theme.badges.tag.warning },
};

const labelOf = (kind: string) => GRANT_TYPES.find((type) => type.kind === kind)?.label ?? kind;

export default function HostAccess() {
  useDocumentTitle('Host Access');
  const queryClient = useQueryClient();
  const params = useParams({ strict: false }) as { serverid?: string };
  const serverid = Number(params.serverid);
  const valid = Number.isFinite(serverid) && serverid > 0;
  const server = useGetApiV1ServersServerid(serverid, { query: { enabled: valid } });
  const query = useGetApiV1AdminServersServeridComposeGrants(serverid, {
    query: { enabled: valid },
  });
  const [editing, setEditing] = useState<StackStatus | null>(null);

  if (query.isLoading) {
    return <LoadingSpinner size="lg" text="Loading host access..." fullScreen />;
  }

  const overview = query.data?.data;
  const serverName = server.data?.data?.server?.name ?? `Server ${serverid}`;

  const saved = () => {
    if (editing) {
      void queryClient.invalidateQueries({
        queryKey: getGetApiV1AdminServersServeridStacksStacknameComposeGrantsQueryKey(
          serverid,
          editing.name
        ),
      });
    }
    void queryClient.invalidateQueries({
      queryKey: getGetApiV1AdminServersServeridComposeGrantsQueryKey(serverid),
    });
    setEditing(null);
  };

  const stateBadge = (stack: StackStatus) => {
    const state = STATE_BADGES[stackPolicyState(stack)];
    const count = stack.violations.length;
    return (
      <span className={cn(theme.badges.tag.base, state.tone)}>
        {stackPolicyState(stack) === 'refused' ? `${state.label} (${count})` : state.label}
      </span>
    );
  };

  const grantsCell = (stack: StackStatus) => {
    const kinds = grantedKinds(stack.grants);
    if (kinds.length === 0) {
      return <span className={cn('text-sm', theme.text.subtle)}>None</span>;
    }
    return (
      <span className="flex flex-wrap gap-1">
        {kinds.map((kind) => (
          <span key={kind} className={cn(theme.badges.tag.base, theme.badges.tag.neutral)}>
            {labelOf(kind)}
          </span>
        ))}
      </span>
    );
  };

  const editButton = (stack: StackStatus) => (
    <div className="flex justify-end">
      <button
        type="button"
        onClick={() => setEditing(stack)}
        aria-label={`Edit host access for ${stack.name}`}
        className={cn('inline-flex min-h-[44px] items-center text-sm', theme.buttons.secondary)}
      >
        <PencilSquareIcon className="h-4 w-4 mr-1.5" />
        Edit
      </button>
    </div>
  );

  return (
    <div className="h-full overflow-auto">
      <div className="px-4 py-6 sm:px-6 lg:px-8">
        <Breadcrumb
          homeHref="/admin/servers"
          items={[{ label: 'Servers', href: '/admin/servers' }, { label: serverName }]}
        />
        <div className="mb-6">
          <h1 className={cn('text-2xl font-bold sm:text-3xl', theme.text.strong)}>Host Access</h1>
          <p className={cn('mt-1 text-sm', theme.text.subtle)}>
            Compose files may only use what lies inside their stack. Grants let a stack on{' '}
            <strong>{serverName}</strong> reach networks, volumes, devices or host paths outside it.
          </p>
          {overview && (
            <p className={cn('mt-1 text-sm', theme.text.subtle)}>
              Grant types this server&apos;s agent accepts:{' '}
              {overview.ceiling.length > 0 ? overview.ceiling.map(labelOf).join(', ') : 'none'}.
            </p>
          )}
        </div>

        {!overview ? (
          <EmptyState
            title="Host access could not be loaded"
            description={messageFromApiError(query.error, 'The server did not answer.')}
            variant="error"
            action={{ label: 'Try Again', onClick: () => void query.refetch() }}
          />
        ) : (
          <div className={theme.table.panel}>
            <Table<StackStatus>
              data={overview.stacks}
              keyExtractor={(stack) => stack.name}
              searchValue={(stack) => stack.name}
              searchPlaceholder="Search stacks..."
              emptyMessage="No stacks on this server"
              emptyIcon={<ShieldCheckIcon className={cn('h-12 w-12 mx-auto', theme.text.info)} />}
              defaultSortKey="name"
              columns={[
                {
                  key: 'name',
                  header: 'Stack',
                  sortValue: (stack) => stack.name,
                  render: (stack) => (
                    <span className={cn('text-sm font-medium', theme.text.strong)}>
                      {stack.name}
                    </span>
                  ),
                },
                {
                  key: 'state',
                  header: 'Policy',
                  sortValue: (stack) => stackPolicyState(stack),
                  render: stateBadge,
                },
                { key: 'grants', header: 'Grants', render: grantsCell },
                { key: 'actions', header: '', className: 'text-right', render: editButton },
              ]}
              renderCard={(stack) => (
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className={cn('text-sm font-medium', theme.text.strong)}>
                      {stack.name}
                    </span>
                    {stateBadge(stack)}
                  </div>
                  {grantsCell(stack)}
                  {editButton(stack)}
                </div>
              )}
            />
          </div>
        )}
      </div>

      {editing && (
        <ComposeGrantsModal
          key={editing.name}
          serverid={serverid}
          stack={editing}
          onClose={() => setEditing(null)}
          onSaved={saved}
        />
      )}
    </div>
  );
}
