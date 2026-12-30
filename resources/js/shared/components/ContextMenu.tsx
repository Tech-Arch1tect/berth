import { useEffect, useLayoutEffect, useRef, type ComponentType, type KeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import { cn } from '../utils/cn';
import type { MenuPosition } from '../utils/menuPosition';
import { theme } from '../theme';

export interface MenuItem {
  label: string;
  icon: ComponentType<{ className?: string }>;
  onSelect: () => void;
  disabled?: boolean;
  danger?: boolean;
}

interface ContextMenuProps {
  label: string;
  position: MenuPosition;
  groups: MenuItem[][];
  onClose: () => void;
}

const MARGIN = 8;

export function ContextMenu({ label, position: { x, y }, groups, onClose }: ContextMenuProps) {
  const menuRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  });

  const enabledItems = () => [
    ...(menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]:enabled') ?? []),
  ];

  useLayoutEffect(() => {
    const menu = menuRef.current;
    if (!menu) return;
    const fit = (wanted: number, size: number, available: number) =>
      `${Math.max(MARGIN, Math.min(wanted, available - size - MARGIN))}px`;
    menu.style.left = fit(x, menu.offsetWidth, window.innerWidth);
    menu.style.top = fit(y, menu.offsetHeight, window.innerHeight);
  }, [x, y, groups]);

  useEffect(() => {
    const openedFrom = document.activeElement;
    const close = () => onCloseRef.current();
    const closeOutside = (event: Event) => {
      if (!menuRef.current?.contains(event.target as Node)) close();
    };
    (enabledItems()[0] ?? menuRef.current)?.focus({ preventScroll: true });
    document.addEventListener('pointerdown', closeOutside);
    window.addEventListener('resize', close);
    return () => {
      document.removeEventListener('pointerdown', closeOutside);
      window.removeEventListener('resize', close);
      if (document.activeElement === document.body && openedFrom instanceof HTMLElement) {
        openedFrom.focus({ preventScroll: true });
      }
    };
  }, []);

  const handleKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Escape' || event.key === 'Tab') {
      event.preventDefault();
      onClose();
      return;
    }
    const items = enabledItems();
    const current = items.indexOf(document.activeElement as HTMLElement);
    const next = {
      ArrowDown: (current + 1) % items.length,
      ArrowUp: current > 0 ? current - 1 : items.length - 1,
      Home: 0,
      End: items.length - 1,
    }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    items[next]?.focus();
  };

  return createPortal(
    <div
      ref={menuRef}
      role="menu"
      aria-label={label}
      tabIndex={-1}
      onKeyDown={handleKeyDown}
      onContextMenu={(event) => event.preventDefault()}
      className={cn(
        'fixed z-50 max-h-[calc(100vh-16px)] min-w-[180px] overflow-y-auto rounded-xl border py-1.5 shadow-xl outline-none',
        'border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900'
      )}
    >
      {groups
        .filter((group) => group.length > 0)
        .map((group, index) => (
          <div
            key={index}
            role="group"
            className={cn(
              index > 0 && 'mt-1.5 border-t border-zinc-200 pt-1.5 dark:border-zinc-800'
            )}
          >
            {group.map(({ label: name, icon: Icon, onSelect, disabled, danger }) => (
              <button
                key={name}
                type="button"
                role="menuitem"
                tabIndex={-1}
                disabled={disabled}
                onClick={() => {
                  onClose();
                  onSelect();
                }}
                className={cn(
                  'flex min-h-[44px] w-full items-center gap-2.5 px-3 py-2 text-left text-sm outline-none lg:min-h-0',
                  'disabled:cursor-not-allowed disabled:opacity-40',
                  danger
                    ? cn(
                        theme.text.danger,
                        'enabled:hover:bg-rose-50 enabled:focus:bg-rose-50 dark:enabled:hover:bg-rose-900/20 dark:enabled:focus:bg-rose-900/20'
                      )
                    : cn(
                        theme.text.standard,
                        'enabled:hover:bg-zinc-100 enabled:focus:bg-zinc-100 dark:enabled:hover:bg-zinc-800 dark:enabled:focus:bg-zinc-800'
                      )
                )}
              >
                <Icon className="h-4 w-4 shrink-0" />
                {name}
              </button>
            ))}
          </div>
        ))}
    </div>,
    document.body
  );
}
