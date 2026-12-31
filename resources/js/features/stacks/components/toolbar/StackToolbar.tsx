import { useState, type ComponentType, type MouseEvent } from 'react';
import { Link, useLocation } from '@tanstack/react-router';
import {
  ArrowDownTrayIcon,
  ArrowPathIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  ClipboardDocumentIcon,
  Cog6ToothIcon,
  DocumentTextIcon,
  HomeIcon,
  PencilSquareIcon,
  SignalSlashIcon,
} from '@heroicons/react/24/outline';
import { ContextMenu } from '../../../../shared/components/ContextMenu';
import { useServerStack } from '../../../../shared/contexts/ServerStackContext';
import { cn } from '../../../../shared/utils/cn';
import { menuPosition, type MenuPosition } from '../../../../shared/utils/menuPosition';
import { theme } from '../../../../shared/theme';
import type { StackPage } from '../../hooks/useStackDetailsPage';
import { QuickActions } from '../QuickActions';

interface StackToolbarProps {
  stack: StackPage;
  showStackActions: boolean;
  onAdvancedOperations: () => void;
  onOpenComposeEditor: () => void;
}

function IconButton({
  icon: Icon,
  title,
  onClick,
  spinning = false,
}: {
  icon: ComponentType<{ className?: string }>;
  title: string;
  onClick: (event: MouseEvent) => void;
  spinning?: boolean;
}) {
  return (
    <button
      type="button"
      title={title}
      aria-label={title}
      disabled={spinning}
      onClick={onClick}
      className={cn(
        theme.buttons.icon,
        'h-11 w-11 p-0 disabled:opacity-50 pointer-fine:h-8 pointer-fine:w-8'
      )}
    >
      <Icon className={cn('h-4 w-4', spinning && 'animate-spin')} />
    </button>
  );
}

export function StackToolbar({
  stack,
  showStackActions,
  onAdvancedOperations,
  onOpenComposeEditor,
}: StackToolbarProps) {
  const { serverId, serverName, stackName } = useServerStack();
  const [docsMenu, setDocsMenu] = useState<MenuPosition | null>(null);
  const { permissions } = stack;
  const lost = stack.connectionStatus === 'disconnected' || stack.connectionStatus === 'error';
  const list = useLocation({ select: ({ state }) => state.stackList });
  const fromAll = list?.scope === 'all';
  const toServer = {
    to: '/servers/$serverid/stacks',
    params: { serverid: String(serverId) },
    search: fromAll ? {} : (list?.filters ?? {}),
  } as const;
  const toList = fromAll ? ({ to: '/stacks', search: list.filters } as const) : toServer;
  const separator = <ChevronRightIcon className={cn('h-4 w-4 shrink-0', theme.text.subtle)} />;

  return (
    <div
      className={cn(
        'flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2 lg:flex-nowrap lg:justify-between lg:py-3',
        theme.surface.muted
      )}
    >
      <nav
        aria-label="Breadcrumb"
        className="flex min-w-0 flex-1 items-center gap-2 lg:flex-initial"
      >
        <Link
          {...toList}
          aria-label={`Back to ${fromAll ? 'all' : serverName} stacks`}
          className={cn(
            'flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center lg:hidden',
            theme.text.standard
          )}
        >
          <ChevronLeftIcon className="h-5 w-5" />
        </Link>
        <div className={cn('hidden min-w-0 items-center gap-2 lg:flex', theme.text.muted)}>
          <Link to="/" aria-label="Dashboard" className="shrink-0 hover:text-teal-600">
            <HomeIcon className="h-4 w-4" />
          </Link>
          {separator}
          <Link {...toServer} className="truncate text-sm font-medium hover:text-teal-600">
            {serverName}
          </Link>
          {separator}
        </div>
        <span className={cn('truncate text-sm font-semibold', theme.text.strong)}>{stackName}</span>
        {lost && (
          <span
            title="Changes appear with a delay until the connection is back"
            className={cn(theme.badges.tag.base, theme.badges.tag.warning, 'shrink-0')}
          >
            <SignalSlashIcon className="h-3 w-3" />
            <span className="hidden sm:inline">Connection lost</span>
          </span>
        )}
      </nav>

      {showStackActions && permissions.canManage && (
        <div className="order-last w-full lg:order-none lg:w-auto">
          <QuickActions
            target={stack.details.data?.services ?? []}
            operations={stack.operations}
            heading="Stack"
          />
        </div>
      )}

      <div className="flex items-center gap-1">
        <IconButton
          icon={ArrowPathIcon}
          title="Refresh all data"
          spinning={stack.isFetching}
          onClick={() => void stack.refresh()}
        />
        <IconButton
          icon={DocumentTextIcon}
          title="Documentation"
          onClick={(event) => setDocsMenu(menuPosition(event))}
        />
        {permissions.canViewFiles && permissions.canWriteFiles && (
          <IconButton
            icon={PencilSquareIcon}
            title="Compose Editor"
            onClick={onOpenComposeEditor}
          />
        )}
        {permissions.canManage && (
          <IconButton
            icon={Cog6ToothIcon}
            title="Advanced operations"
            onClick={onAdvancedOperations}
          />
        )}
      </div>

      {docsMenu && (
        <ContextMenu
          label="Stack documentation"
          position={docsMenu}
          onClose={() => setDocsMenu(null)}
          groups={[
            [
              {
                label: 'Copy to clipboard',
                icon: ClipboardDocumentIcon,
                onSelect: () => void stack.copyDocumentation(),
              },
              {
                label: 'Download as file',
                icon: ArrowDownTrayIcon,
                onSelect: stack.downloadDocumentation,
              },
            ],
          ]}
        />
      )}
    </div>
  );
}
