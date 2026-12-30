import { useState, type UIEvent } from 'react';
import { Link } from '@tanstack/react-router';
import {
  ArrowPathIcon,
  ClockIcon,
  Cog6ToothIcon,
  ExclamationTriangleIcon,
  ServerIcon,
} from '@heroicons/react/24/outline';
import { useAuth } from '../../../shared/auth/auth-context';
import { userIsAdmin } from '../../../shared/auth/roles';
import { LoadingSpinner } from '../../../shared/components/LoadingSpinner';
import { SectionTabs } from '../../../shared/components/SectionTabs';
import { UpdatedAgo } from '../../../shared/components/UpdatedAgo';
import { useDocumentTitle } from '../../../shared/hooks/useDocumentTitle';
import { theme } from '../../../shared/theme';
import { cn } from '../../../shared/utils/cn';
import { ActivitySection, AttentionSection, ServersSection } from '../components/DashboardSections';
import { useDashboard, type DashboardData } from '../hooks/useDashboard';

const SECTIONS = {
  servers: 'dashboard-servers',
  attention: 'dashboard-attention',
  activity: 'dashboard-activity',
};
const iconButton = cn('flex h-11 w-11 items-center justify-center', theme.buttons.ghost);

function scrollToSection(id: string) {
  const section = document.getElementById(id);
  if (!section) return;
  section.scrollIntoView({ behavior: 'smooth', block: 'start' });
  section.classList.add('animate-highlight-flash');
  section.addEventListener(
    'animationend',
    () => section.classList.remove('animate-highlight-flash'),
    { once: true }
  );
}

const Share = ({ part, all, label }: { part: number; all: number; label: string }) => (
  <span>
    <span className={cn(all > 0 && part === all && theme.text.success)}>{part}</span>
    {`/${all} ${label}`}
  </span>
);

const StatusBar = ({ totals, updatedAt }: Pick<DashboardData, 'totals' | 'updatedAt'>) => (
  <div
    className={cn(
      'flex min-h-6 shrink-0 flex-wrap items-center gap-x-4 border-t border-zinc-200 px-3 text-xs dark:border-zinc-800',
      theme.surface.muted,
      theme.text.muted
    )}
  >
    <Share part={totals.online} all={totals.active} label="servers online" />
    <Share part={totals.healthy} all={totals.stacks} label="stacks healthy" />
    {totals.starting > 0 && (
      <span className={theme.text.warning}>{`${totals.starting} starting`}</span>
    )}
    {totals.unhealthy > 0 && (
      <span className={theme.text.danger}>{`${totals.unhealthy} unhealthy`}</span>
    )}
    <span className="ml-auto">
      <UpdatedAgo at={updatedAt} />
    </span>
  </div>
);

export default function Dashboard() {
  useDocumentTitle('Dashboard');
  const isAdmin = userIsAdmin(useAuth().user);
  const [activeSection, setActiveSection] = useState(SECTIONS.servers);
  const data = useDashboard();

  if (data.serversQuery.isLoading) {
    return <LoadingSpinner size="lg" text="Loading dashboard..." />;
  }

  const followScroll = ({ currentTarget }: UIEvent<HTMLDivElement>) => {
    const line = currentTarget.getBoundingClientRect().top + 100;
    const passed = Object.values(SECTIONS).filter(
      (id) => (document.getElementById(id)?.getBoundingClientRect().top ?? Infinity) <= line
    );
    setActiveSection(passed[passed.length - 1] ?? SECTIONS.servers);
  };

  return (
    <div className="flex h-full flex-col overflow-hidden">
      <div
        className={cn(
          'flex shrink-0 items-center gap-1 border-b border-zinc-200 px-4 py-2 dark:border-zinc-800',
          theme.surface.muted
        )}
      >
        <h1 className={cn('mr-auto text-lg font-bold', theme.brand.titleColor)}>Dashboard</h1>
        <button
          type="button"
          onClick={data.refetch}
          disabled={data.isFetching}
          title="Refresh all data"
          aria-label="Refresh all data"
          className={cn(iconButton, theme.text.muted)}
        >
          <ArrowPathIcon className={cn('h-4 w-4', data.isFetching && 'animate-spin')} />
        </button>
        {isAdmin && (
          <Link
            to="/admin/servers"
            title="Server management"
            aria-label="Server management"
            className={cn(iconButton, theme.text.muted)}
          >
            <Cog6ToothIcon className="h-4 w-4" />
          </Link>
        )}
      </div>

      <SectionTabs
        tabs={[
          { id: SECTIONS.servers, label: 'Servers', icon: ServerIcon },
          {
            id: SECTIONS.attention,
            label: 'Needs attention',
            icon: ExclamationTriangleIcon,
            badge: data.attentionCount || undefined,
          },
          { id: SECTIONS.activity, label: 'Activity', icon: ClockIcon },
        ]}
        activeTab={activeSection}
        onTabChange={scrollToSection}
        aria-label="Dashboard sections"
      />

      <div
        onScroll={followScroll}
        className="min-h-0 flex-1 overflow-auto bg-white p-4 dark:bg-zinc-900 sm:p-6"
      >
        <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-3">
          <div className="min-w-0 space-y-6 lg:col-span-2">
            <ServersSection id={SECTIONS.servers} data={data} />
            <AttentionSection id={SECTIONS.attention} data={data} />
          </div>
          <ActivitySection id={SECTIONS.activity} data={data} />
        </div>
      </div>

      <StatusBar totals={data.totals} updatedAt={data.updatedAt} />
    </div>
  );
}
