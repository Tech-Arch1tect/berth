import { useState } from 'react';
import { Link } from '@tanstack/react-router';
import {
  ArchiveBoxIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  ExclamationTriangleIcon,
} from '@heroicons/react/24/outline';
import { useGetApiV1Backups } from '../../../api/generated/backups/backups';
import type { ServerBackups, StackBackupSummary } from '../../../api/generated/models';
import { AdminPage } from '../../../shared/components/AdminPage';
import { Banner } from '../../../shared/components/Banner';
import { EmptyState } from '../../../shared/components/EmptyState';
import { theme } from '../../../shared/theme';
import { cn } from '../../../shared/utils/cn';
import { formatBytes, formatRelativeTime } from '../../../shared/utils/formatters';
import { OrphanedStackBackups } from '../components/OrphanedStackBackups';

const row =
  'flex min-h-11 w-full items-center gap-3 px-4 py-3 text-left hover:bg-zinc-50 dark:hover:bg-zinc-800/50';

function StackLine({ stack }: { stack: StackBackupSummary }) {
  const { run_count: count, latest_run: latest, repo_size_bytes: size } = stack;
  const facts = count
    ? [
        `${count} ${count === 1 ? 'backup' : 'backups'}`,
        `latest ${latest?.started_at ? formatRelativeTime(latest.started_at) : 'unknown'}`,
        size && `${formatBytes(size)} on disk`,
      ]
    : ['Never backed up'];
  return (
    <span className="min-w-0 flex-1">
      <span className={cn('block truncate font-medium', theme.text.strong)}>
        {stack.stack_name}
      </span>
      <span className={cn('block text-sm', theme.text.muted)}>
        {facts.filter(Boolean).join(' · ')}
      </span>
    </span>
  );
}

function GoneStack({ serverid, stack }: { serverid: number; stack: StackBackupSummary }) {
  const [open, setOpen] = useState(false);
  const Chevron = open ? ChevronDownIcon : ChevronRightIcon;
  return (
    <li>
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className={row}>
        <Chevron className={cn('h-4 w-4 shrink-0', theme.text.muted)} />
        <StackLine stack={stack} />
      </button>
      {open && <OrphanedStackBackups serverid={serverid} stackname={stack.stack_name} />}
    </li>
  );
}

function ServerSection({ server }: { server: ServerBackups }) {
  const { server_id: id, stacks, enabled, configured, error } = server;
  const gone = stacks.filter((stack) => !stack.stack_exists);
  const live = stacks.filter((stack) => stack.stack_exists);
  const state = !enabled
    ? 'Backups not enabled for this server'
    : configured
      ? `${stacks.length} ${stacks.length === 1 ? 'stack' : 'stacks'}`
      : 'The agent has no backup location configured';

  return (
    <section
      className={cn('mb-6 divide-y divide-zinc-200 dark:divide-zinc-800', theme.table.panel)}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
        <h2 className={cn('font-medium', theme.text.strong)}>{server.server_name}</h2>
        <span className={cn('text-sm', theme.text.muted)}>{state}</span>
      </div>
      {error && (
        <div className="p-4">
          <Banner tone="danger">{error}</Banner>
        </div>
      )}
      {!error && stacks.length === 0 && (
        <p className={cn('px-4 py-3 text-sm', theme.text.muted)}>
          No stacks you can read backups for.
        </p>
      )}
      {gone.length > 0 && (
        <div className={theme.intent.warning.surface}>
          <p
            className={cn(
              'flex items-center gap-2 px-4 py-2 text-sm font-medium',
              theme.intent.warning.textStrong
            )}
          >
            <ExclamationTriangleIcon className="h-4 w-4 shrink-0" />
            {`${gone.length} ${gone.length === 1 ? 'stack no longer exists, but its' : 'stacks no longer exist, but their'} backups remain`}
          </p>
          <ul>
            {gone.map((stack) => (
              <GoneStack key={stack.stack_name} serverid={id} stack={stack} />
            ))}
          </ul>
        </div>
      )}
      {live.map((stack) => (
        <Link
          key={stack.stack_name}
          to="/servers/$serverid/stacks/$stackname"
          params={{ serverid: String(id), stackname: stack.stack_name }}
          search={{ tab: 'backups' }}
          className={row}
        >
          <StackLine stack={stack} />
          <ChevronRightIcon className={cn('h-4 w-4 shrink-0', theme.text.muted)} />
        </Link>
      ))}
    </section>
  );
}

export default function BackupsOverview() {
  const query = useGetApiV1Backups();
  const servers = query.data?.data?.servers ?? [];

  return (
    <AdminPage title="Backups" query={query}>
      {servers.length === 0 && (
        <EmptyState
          icon={ArchiveBoxIcon}
          title="No backups to show"
          description="You do not have permission to read backups on any server."
        />
      )}
      {servers.map((server) => (
        <ServerSection key={server.server_id} server={server} />
      ))}
    </AdminPage>
  );
}
