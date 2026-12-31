import { useLocation } from '@tanstack/react-router';
import { useState, type ReactNode } from 'react';
import {
  ArrowLeftOnRectangleIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  EllipsisHorizontalIcon,
  MoonIcon,
  ServerIcon,
  SunIcon,
} from '@heroicons/react/24/outline';
import { useGetApiV1Version } from '../../api/generated/system/system';
import {
  OperationsDock,
  OPERATIONS_DOCK_EXPANDED_HEIGHT,
  OPERATIONS_DOCK_STRIP_HEIGHT,
} from '../../features/operations/components/OperationsDock';
import { useOperationsContext } from '../../features/operations/contexts/OperationsContext';
import { useTerminalPanel } from '../../features/terminal/contexts/TerminalPanelContext';
import { useAuth } from '../auth/auth-context';
import { userIsAdmin } from '../auth/roles';
import { Sheet } from '../components/Sheet';
import { useDarkMode } from '../hooks/useDarkMode';
import { useIsDesktop } from '../hooks/useMediaQuery';
import { theme } from '../theme';
import { cn } from '../utils/cn';
import { StorageManager } from '../utils/storage';
import {
  accountNavigation,
  adminNavigation,
  isCurrent,
  phoneBarItem,
  primaryNavigation,
  type NavBadge,
  type NavItem,
} from './navigation';
import { NavLink } from './NavLink';

const TAB_BAR_CLEARANCE = 'pb-[calc(4rem+env(safe-area-inset-bottom))] lg:pb-0';
const line = 'border-zinc-200 dark:border-zinc-800';
const barItems = primaryNavigation.filter((item) => item.onPhoneBar);
const otherItems = primaryNavigation.filter((item) => !item.onPhoneBar);

export default function Layout({ children }: { children: ReactNode }) {
  const { user, logout } = useAuth();
  const { pathname } = useLocation();
  const { isDark, toggleDarkMode } = useDarkMode();
  const [moreOpen, setMoreOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(() => StorageManager.sidebar.isCollapsed());
  const { state: terminal } = useTerminalPanel();
  const isDesktop = useIsDesktop();
  const { operations, dockState, setDockState } = useOperationsContext();
  const runningCount = operations.filter((op) => op.running).length;
  const opsBadge =
    operations.length > 0
      ? { count: runningCount || operations.length, live: runningCount > 0 }
      : undefined;

  const [prevRunningCount, setPrevRunningCount] = useState(0);
  if (runningCount !== prevRunningCount) {
    setPrevRunningCount(runningCount);
    if (runningCount > prevRunningCount) setDockState('expanded');
  }

  const dockExpanded = dockState === 'expanded';
  const dockVisible = operations.length > 0 && dockState !== 'hidden';
  const dockHeight = dockExpanded ? OPERATIONS_DOCK_EXPANDED_HEIGHT : OPERATIONS_DOCK_STRIP_HEIGHT;
  const terminalHeight = terminal.isOpen && terminal.tabs.length > 0 ? terminal.height : 0;

  const { data: versionResponse } = useGetApiV1Version();
  const appVersion = versionResponse?.data?.version ?? 'dev';

  if (!user) return null;

  const groups: { title?: string; items: NavItem[] }[] = [
    { items: isDesktop ? primaryNavigation : otherItems },
    { title: 'Account', items: accountNavigation },
    ...(userIsAdmin(user) ? [{ title: 'Admin', items: adminNavigation }] : []),
  ];
  const rail = isDesktop && collapsed;
  const closeMore = () => setMoreOpen(false);

  const menu = (
    <nav aria-label="Pages" className="space-y-1">
      {groups.map(({ title, items }) => (
        <div key={title ?? 'main'} className="space-y-1">
          {title && rail && <div className={cn('my-2 border-t', line)} />}
          {title && !rail && (
            <p
              className={cn(
                'px-3 pb-1 pt-4 text-xs font-semibold uppercase tracking-wider',
                theme.text.subtle
              )}
            >
              {title}
            </p>
          )}
          {items.map((item) => (
            <NavLink
              key={item.name}
              item={item}
              place={rail ? 'rail' : 'list'}
              badge={badgeFor(item, opsBadge)}
              onClick={closeMore}
            />
          ))}
        </div>
      ))}
    </nav>
  );

  const identity = (
    <div
      className="flex min-w-0 items-center gap-3"
      title={rail ? `${user.username} (${user.email})` : undefined}
    >
      <div className={cn(theme.badges.userInitials, 'shrink-0')}>
        {user.username.charAt(0).toUpperCase()}
      </div>
      {!rail && (
        <div className="min-w-0">
          <p className={cn('truncate text-sm font-semibold', theme.text.strong)}>{user.username}</p>
          <p className={cn('truncate text-xs', theme.text.subtle)}>{user.email}</p>
        </div>
      )}
    </div>
  );

  const actions = [
    {
      label: isDark ? 'Switch to light' : 'Switch to dark',
      icon: isDark ? SunIcon : MoonIcon,
      onClick: toggleDarkMode,
    },
    { label: 'Log out', icon: ArrowLeftOnRectangleIcon, onClick: () => void logout() },
  ].map(({ label, icon: Icon, onClick }) => (
    <button
      key={label}
      type="button"
      onClick={onClick}
      aria-label={label}
      title={rail ? label : undefined}
      className={cn(
        theme.navigation.itemBase,
        theme.navigation.itemInactive,
        'w-full',
        rail ? 'justify-center px-0' : 'gap-3'
      )}
    >
      <Icon className={cn(theme.navigation.iconBase, theme.navigation.iconInactive)} />
      {!rail && label}
    </button>
  ));

  return (
    <div className={theme.layout.appShell}>
      {isDesktop && (
        <aside
          className={cn(
            'fixed inset-y-0 left-0 z-40 flex flex-col shadow-xl transition-all duration-300 ease-in-out dark:shadow-black/20',
            theme.surface.sidebar,
            rail ? 'w-16' : 'w-72'
          )}
        >
          <div
            className={cn(
              'flex items-center gap-3 border-b py-4',
              line,
              rail ? 'justify-center' : 'px-6'
            )}
          >
            <div
              className={cn(
                'flex h-10 w-10 shrink-0 items-center justify-center rounded-xl',
                theme.brand.accent
              )}
            >
              <ServerIcon className="h-6 w-6" />
            </div>
            {!rail && (
              <div>
                <h1 className={cn('text-xl font-bold', theme.brand.titleColor)}>Berth</h1>
                <p className={cn('text-xs', theme.text.subtle)}>{appVersion}</p>
              </div>
            )}
          </div>

          <div className={cn('flex-1 overflow-y-auto py-6', rail ? 'px-2' : 'px-4')}>{menu}</div>

          <div
            className={cn('flex border-t p-3', line, rail ? 'justify-center px-2' : 'justify-end')}
          >
            <button
              type="button"
              onClick={() => {
                setCollapsed(!collapsed);
                StorageManager.sidebar.setCollapsed(!collapsed);
              }}
              className={cn(theme.buttons.ghost, theme.text.muted)}
              aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            >
              {collapsed ? (
                <ChevronRightIcon className="h-5 w-5" />
              ) : (
                <ChevronLeftIcon className="h-5 w-5" />
              )}
            </button>
          </div>

          <div className={cn('space-y-1 border-t py-4', line, rail ? 'px-2' : 'px-4')}>
            <div
              className={cn(
                'mb-3 flex rounded-xl',
                rail ? 'justify-center' : cn('px-3 py-2', theme.surface.muted)
              )}
            >
              {identity}
            </div>
            {actions}
          </div>
        </aside>
      )}

      <div
        className={cn(
          'flex flex-col transition-[padding-left] duration-300',
          collapsed ? 'lg:pl-16' : 'lg:pl-72',
          TAB_BAR_CLEARANCE
        )}
        style={{ height: `calc(100vh - ${terminalHeight + (dockVisible ? dockHeight : 0)}px)` }}
      >
        <main className="flex h-full flex-1 flex-col overflow-hidden">{children}</main>
      </div>

      {dockVisible && (
        <OperationsDock
          expanded={dockExpanded}
          onToggleExpanded={() => setDockState(dockExpanded ? 'collapsed' : 'expanded')}
          onDismiss={() => setDockState('hidden')}
          className={collapsed ? 'lg:left-16' : 'lg:left-72'}
          style={{
            bottom: isDesktop
              ? terminalHeight
              : `calc(4rem + env(safe-area-inset-bottom) + ${terminalHeight}px)`,
          }}
        />
      )}

      {!isDesktop && moreOpen && (
        <Sheet label="More" onClose={closeMore} header={identity}>
          <div className="p-3">
            {menu}
            <div className={cn('my-3 border-t', line)} />
            {actions}
            <p className={cn('px-3 pt-3 text-xs', theme.text.subtle)}>Berth {appVersion}</p>
          </div>
        </Sheet>
      )}

      {!isDesktop && (
        <nav
          aria-label="Primary"
          className={cn(
            'fixed inset-x-0 bottom-0 z-40 grid grid-cols-4 border-t bg-white pb-[env(safe-area-inset-bottom)] dark:bg-zinc-900',
            line
          )}
        >
          {barItems.map((item) => (
            <NavLink
              key={item.name}
              item={item}
              place="phoneBar"
              badge={badgeFor(item, opsBadge)}
            />
          ))}
          <button
            type="button"
            onClick={() => setMoreOpen(true)}
            aria-haspopup="dialog"
            aria-expanded={moreOpen}
            className={phoneBarItem(!barItems.some((item) => isCurrent(item, pathname)))}
          >
            <EllipsisHorizontalIcon className="h-6 w-6" />
            More
          </button>
        </nav>
      )}
    </div>
  );
}

const badgeFor = ({ name }: NavItem, badge?: NavBadge) => (name === 'Activity' ? badge : undefined);
