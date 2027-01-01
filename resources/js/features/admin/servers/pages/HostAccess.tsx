import { useState } from 'react';
import { useParams } from '@tanstack/react-router';
import { ShieldCheckIcon } from '@heroicons/react/24/outline';
import { AdminPage } from '../../../../shared/components/AdminPage';
import { Tag } from '../../../../shared/components/Details';
import { Table } from '../../../../shared/components/Table';
import { editAction } from '../../../../shared/utils/rowActions';
import { useGetApiV1AdminServersServeridComposeGrants } from '../../../../api/generated/compose-grants/compose-grants';
import { useGetApiV1ServersServerid } from '../../../../api/generated/servers/servers';
import type { StackStatus } from '../../../../api/generated/models';
import { ComposeGrantsModal } from '../components/ComposeGrantsModal';
import { grantLabel, grantedKinds, stackPolicyState } from '../composeGrants';

const STATE_BADGES = {
  allowed: { label: 'Allowed', tone: 'success' },
  refused: { label: 'Refused', tone: 'danger' },
  unreadable: { label: 'Cannot load', tone: 'warning' },
} as const;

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
      <Tag tone={tone}>
        {policy === 'refused' ? `${label} (${stack.violations.length})` : label}
      </Tag>
    );
  };

  const grantsCell = (stack: StackStatus) => {
    const kinds = grantedKinds(stack.grants);
    if (kinds.length === 0) return 'None';
    return (
      <span className="flex flex-wrap gap-1">
        {kinds.map((kind) => (
          <Tag key={kind}>{grantLabel(kind)}</Tag>
        ))}
      </span>
    );
  };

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
        <Table<StackStatus>
          data={overview?.stacks ?? []}
          keyExtractor={(stack) => stack.name}
          searchValue={(stack) => stack.name}
          searchPlaceholder="Search stacks..."
          emptyMessage="No stacks on this server"
          emptyIcon={ShieldCheckIcon}
          defaultSortKey="Stack"
          columns={[
            { header: 'Stack', value: (stack) => stack.name },
            { header: 'Policy', value: stackPolicyState, render: stateBadge },
            { header: 'Grants', render: grantsCell },
          ]}
          actions={(stack) => [editAction(() => setEditing(stack))]}
        />
      </AdminPage>

      {editing && (
        <ComposeGrantsModal serverid={serverid} stack={editing} onClose={() => setEditing(null)} />
      )}
    </>
  );
}
