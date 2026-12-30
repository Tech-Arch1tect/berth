import { useEffect, useRef, type KeyboardEvent, type MouseEvent } from 'react';
import { XMarkIcon } from '@heroicons/react/24/outline';
import { cn } from '../../../../shared/utils/cn';
import { theme } from '../../../../shared/theme';
import type { OpenTab } from '../../types';
import { FileIcon } from '../FileIcon';

interface TabBarProps {
  tabs: OpenTab[];
  activeTabId: string | null;
  onSelect: (tabId: string) => void;
  onClose: (tab: OpenTab) => void;
  onContextMenu: (event: MouseEvent, tab: OpenTab) => void;
}

export function TabBar({ tabs, activeTabId, onSelect, onClose, onContextMenu }: TabBarProps) {
  const listRef = useRef<HTMLDivElement>(null);
  const tabElements = () => [
    ...(listRef.current?.querySelectorAll<HTMLElement>('[role="tab"]') ?? []),
  ];

  useEffect(() => {
    const active = tabElements().find((tab) => tab.ariaSelected === 'true');
    active?.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'nearest' });
    if (document.activeElement === document.body) active?.focus({ preventScroll: true });
  }, [activeTabId]);

  if (tabs.length === 0) return null;

  const handleKeyDown = (event: KeyboardEvent, index: number) => {
    if (event.key === 'Delete') {
      onClose(tabs[index]);
      return;
    }
    const next = {
      ArrowRight: (index + 1) % tabs.length,
      ArrowLeft: (index + tabs.length - 1) % tabs.length,
      Home: 0,
      End: tabs.length - 1,
    }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    tabElements()[next].focus();
    onSelect(tabs[next].id);
  };

  return (
    <div
      ref={listRef}
      role="tablist"
      aria-label="Open files"
      className={cn(
        'scrollbar-thin flex shrink-0 overflow-x-auto border-b border-zinc-200 dark:border-zinc-800',
        theme.surface.muted
      )}
    >
      {tabs.map((tab, index) => {
        const active = tab.id === activeTabId;
        return (
          <div
            key={tab.id}
            role="presentation"
            data-tab-id={tab.id}
            onMouseDown={(event) => {
              if (event.button !== 1) return;
              event.preventDefault();
              onClose(tab);
            }}
            onContextMenu={(event) => onContextMenu(event, tab)}
            className={cn(
              'group flex h-11 shrink-0 select-none items-center border-b-2 border-r border-r-zinc-200 pointer-fine:h-9 pointer-fine:pr-2 dark:border-r-zinc-700',
              active
                ? 'border-b-teal-500 bg-white dark:bg-zinc-900'
                : 'border-b-transparent hover:bg-zinc-50 dark:hover:bg-zinc-800'
            )}
          >
            <button
              type="button"
              role="tab"
              aria-selected={active}
              tabIndex={active ? 0 : -1}
              onClick={() => onSelect(tab.id)}
              onKeyDown={(event) => handleKeyDown(event, index)}
              className={cn(
                'flex h-full items-center gap-2 pl-3 pr-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-teal-500',
                active ? cn(theme.text.strong, 'font-medium') : theme.text.muted
              )}
            >
              <FileIcon fileName={tab.name} isDirectory={false} className="h-4 w-4 shrink-0" />
              <span className="max-w-32 truncate" title={tab.path}>
                {tab.name}
              </span>
              {tab.isDirty && (
                <span
                  role="img"
                  aria-label="Unsaved changes"
                  className="h-2 w-2 rounded-full bg-zinc-400 dark:bg-zinc-500"
                />
              )}
            </button>
            <button
              type="button"
              tabIndex={-1}
              onClick={() => onClose(tab)}
              aria-label={`Close ${tab.name}`}
              className={cn(
                'flex h-11 w-11 items-center justify-center rounded pointer-fine:h-5 pointer-fine:w-5',
                'hover:bg-zinc-200 dark:hover:bg-zinc-700',
                !active && 'pointer-fine:opacity-0 pointer-fine:group-hover:opacity-100',
                theme.text.subtle
              )}
            >
              <XMarkIcon className="h-3.5 w-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
