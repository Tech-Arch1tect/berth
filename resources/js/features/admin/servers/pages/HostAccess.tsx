import { useState } from 'react';
import { useParams } from '@tanstack/react-router';
import { PencilSquareIcon, ShieldCheckIcon } from '@heroicons/react/24/outline';
import { AdminPage } from '../../../../shared/components/AdminPage';
import { Button } from '../../../../shared/components/Button';
import { Table } from '../../../../shared/components/Table';
import { cn } from '../../../../shared/utils/cn';
import { theme } from '../../../../shared/theme';
import { useGetApiV1AdminServersServeridComposeGrants } from '../../../../api/generated/compose-grants/compose-grants';
import { useGetApiV1ServersServerid } from '../../../../api/generated/servers/servers';
import type { StackStatus } from '../../../../api/generated/models';
import { ComposeGrantsModal } from '../components/ComposeGrantsModal';
import { grantLabel, grantedKinds, stackPolicyState } from '../composeGrants';

const STATE_BADGES = {
  allowed: { label: 'Allowed', tone: theme.badges.tag.success },
  refused: { label: 'Refused', tone: theme.badges.tag.danger },
  unreadable: { label: 'Cannot load', tone: theme.badges.tag.warning },
};

export default function HostAccess() {
  const params = useParams({ strict: false }) as { serverid?: string };
  const serverid = Number(params.serverid);
  const enabled = Number.isFinite(serverid) && serverid > 0;
  const server = useGetApiV1ServersServerid(serverid, { query: { enabled } });
  const query = useGetApiV1AdminServersServeridComposeGrants(serverid, { query: { enabled } });
  const [editing, setEditing] = useState<StackStatus | null>(null);

  const overview = query.data?.data;
  const serverName = server.data?.data?.server?.name ?? `Server ${serverid}`;

  const stateBadge = (stack: StackStatus) => {
    const policy = stackPolicyState(stack);
    const { label, tone } = STATE_BADGES[policy];
    return (
      <span className={cn(theme.badges.tag.base, tone)}>
        {policy === 'refused' ? `${label} (${stack.violations.length})` : label}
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
            {grantLabel(kind)}
          </span>
        ))}
      </span>
    );
  };

  const editButton = (stack: StackStatus) => (
    <div className="flex justify-end">
      <Button
        icon={PencilSquareIcon}
        onClick={() => setEditing(stack)}
        aria-label={`Edit host access for ${stack.name}`}
      >
        Edit
      </Button>
    </div>
  );

  return (
    <>
      <AdminPage
        title="Host Access"
        breadcrumb={[{ label: 'Servers', href: '/admin/servers' }, { label: serverName }]}
        description={
          <>
            Compose files may only use what lies inside their stack. Grants let a stack on{' '}
            <strong>{serverName}</strong> reach networks, volumes, devices or host paths outside it.
            {overview && (
              <span className="mt-1 block">
                Grant types this server&apos;s agent accepts:{' '}
                {overview.ceiling.map(grantLabel).join(', ') || 'none'}.
              </span>
            )}
          </>
        }
        query={query}
      >
        <div className={theme.table.panel}>
          <Table<StackStatus>
            data={overview?.stacks ?? []}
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
                  <span className={cn('text-sm font-medium', theme.text.strong)}>{stack.name}</span>
                ),
              },
              {
                key: 'state',
                header: 'Policy',
                sortValue: stackPolicyState,
                render: stateBadge,
              },
              { key: 'grants', header: 'Grants', render: grantsCell },
              { key: 'actions', header: '', className: 'text-right', render: editButton },
            ]}
            renderCard={(stack) => (
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className={cn('text-sm font-medium', theme.text.strong)}>{stack.name}</span>
                  {stateBadge(stack)}
                </div>
                {grantsCell(stack)}
                {editButton(stack)}
              </div>
            )}
          />
        </div>
      </AdminPage>

      {editing && (
        <ComposeGrantsModal serverid={serverid} stack={editing} onClose={() => setEditing(null)} />
      )}
    </>
  );
}
