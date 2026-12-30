import { useState, type ReactNode } from 'react';
import { ChevronLeftIcon, ChevronRightIcon } from '@heroicons/react/24/outline';
import { BackBar } from '../../../../shared/components/BackBar';
import { useIsDesktop } from '../../../../shared/hooks/useMediaQuery';
import { cn } from '../../../../shared/utils/cn';
import { theme } from '../../../../shared/theme';
import { ResizableDivider } from './ResizableDivider';

const MIN_WIDTH = 200;
const DEFAULT_WIDTH = 280;
const WIDTH_KEY = 'berth-file-manager-sidebar-width';
const COLLAPSED_KEY = 'berth-file-manager-sidebar-collapsed';

interface FileManagerLayoutProps {
  toolbar: ReactNode;
  sidebar: ReactNode;
  editor: ReactNode;
  statusBar: ReactNode;
  mobilePane: 'explorer' | 'editor';
  onShowExplorer: () => void;
}

export function FileManagerLayout({
  toolbar,
  sidebar,
  editor,
  statusBar,
  mobilePane,
  onShowExplorer,
}: FileManagerLayoutProps) {
  const isDesktop = useIsDesktop();
  const [container, setContainer] = useState<HTMLDivElement | null>(null);
  const [width, setWidth] = useState(
    () => Number(localStorage.getItem(WIDTH_KEY)) || DEFAULT_WIDTH
  );
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem(COLLAPSED_KEY) === 'true');

  const maxWidth = Math.max(MIN_WIDTH, Math.floor((container?.offsetWidth ?? 0) / 2));
  const resize = (wanted: number) => {
    const next = Math.round(Math.min(Math.max(wanted, MIN_WIDTH), maxWidth));
    localStorage.setItem(WIDTH_KEY, String(next));
    setWidth(next);
  };
  const collapse = (next: boolean) => {
    localStorage.setItem(COLLAPSED_KEY, String(next));
    setCollapsed(next);
  };

  const border = 'border-zinc-200 dark:border-zinc-800';
  const showSidebar = isDesktop ? !collapsed : mobilePane === 'explorer';
  const showEditor = isDesktop || mobilePane === 'editor';

  return (
    <div className={cn('flex h-full flex-col', theme.surface.panel)}>
      <div className={cn('shrink-0 border-b', border)}>{toolbar}</div>

      <div ref={setContainer} className="flex min-h-0 flex-1 bg-white dark:bg-zinc-900">
        {showSidebar && (
          <div
            className={cn(
              'flex flex-col overflow-hidden',
              isDesktop ? 'max-w-[50%] shrink-0' : 'w-full'
            )}
            style={isDesktop ? { width } : undefined}
          >
            {isDesktop && (
              <div
                className={cn(
                  'flex shrink-0 items-center justify-between border-b px-3 py-1',
                  border,
                  theme.surface.muted
                )}
              >
                <span
                  className={cn('text-xs font-bold uppercase tracking-wider', theme.text.muted)}
                >
                  Explorer
                </span>
                <button
                  type="button"
                  aria-label="Collapse sidebar"
                  onClick={() => collapse(true)}
                  className={cn(
                    theme.buttons.icon,
                    'min-h-[44px] min-w-[44px] pointer-fine:min-h-9 pointer-fine:min-w-9'
                  )}
                >
                  <ChevronLeftIcon className="h-4 w-4" />
                </button>
              </div>
            )}
            <div className="min-h-0 flex-1">{sidebar}</div>
          </div>
        )}

        {isDesktop &&
          (collapsed ? (
            <button
              type="button"
              aria-label="Expand sidebar"
              onClick={() => collapse(false)}
              className={cn(
                'flex w-11 shrink-0 items-center justify-center border-r transition-colors hover:bg-zinc-200 pointer-fine:w-6 dark:hover:bg-zinc-700',
                border,
                theme.surface.muted,
                theme.text.muted
              )}
            >
              <ChevronRightIcon className="h-4 w-4" />
            </button>
          ) : (
            <ResizableDivider width={width} min={MIN_WIDTH} max={maxWidth} onResize={resize} />
          ))}

        <div className={cn('min-w-0 flex-1 flex-col', showEditor ? 'flex' : 'hidden')}>
          {!isDesktop && <BackBar label="Files" onBack={onShowExplorer} />}
          <div className="min-h-0 flex-1">{editor}</div>
        </div>
      </div>

      <div className={cn('shrink-0 border-t', border)}>{statusBar}</div>
    </div>
  );
}
