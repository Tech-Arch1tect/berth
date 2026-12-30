import { Fragment, useState, type DragEvent, type KeyboardEvent, type MouseEvent } from 'react';
import {
  ArrowPathIcon,
  ChevronRightIcon,
  EllipsisVerticalIcon,
  ExclamationTriangleIcon,
  FolderOpenIcon,
} from '@heroicons/react/24/outline';
import type { FileEntry } from '../../../../api/generated/models';
import { EmptyState } from '../../../../shared/components/EmptyState';
import { LoadingSpinner } from '../../../../shared/components/LoadingSpinner';
import { cn } from '../../../../shared/utils/cn';
import { theme } from '../../../../shared/theme';
import type { useNestedFileTree } from '../../hooks/useNestedFileTree';
import type { MenuTarget } from '../../utils/fileMenus';
import { parentOf } from '../../utils/movedPath';
import { FileIcon } from '../FileIcon';

type Tree = ReturnType<typeof useNestedFileTree>;

interface FileTreeProps {
  tree: Tree;
  canWrite: boolean;
  onMove: (sourcePath: string, directory: string) => void;
  onContextMenu: (event: MouseEvent, target: MenuTarget) => void;
}

interface Row {
  entry: FileEntry;
  level: number;
}

const visibleRows = (tree: Tree, directory = '', level = 1): Row[] =>
  (tree.getChildren(directory) ?? []).flatMap((entry) => [
    { entry, level },
    ...(tree.isExpanded(entry.path) ? visibleRows(tree, entry.path, level + 1) : []),
  ]);

const indent = (level: number) => ({ paddingLeft: `${level * 16 - 8}px` });

function showDragLabel(event: DragEvent) {
  const label = event.currentTarget
    .querySelector('[data-drag-label]')
    ?.cloneNode(true) as HTMLElement;
  label.className =
    'absolute -top-[1000px] flex items-center gap-2 rounded-lg bg-blue-500 px-3 py-2 text-sm font-medium text-white shadow-lg';
  document.body.append(label);
  event.dataTransfer.setDragImage(label, 0, 0);
  setTimeout(() => label.remove());
}

export function FileTree({ tree, canWrite, onMove, onContextMenu }: FileTreeProps) {
  const [focusedPath, setFocusedPath] = useState<string | null>(null);
  const [draggedPath, setDraggedPath] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<string | null>(null);

  const problem = tree.getError('');
  if (problem) {
    return (
      <EmptyState
        icon={ExclamationTriangleIcon}
        title="Failed to load"
        description={problem}
        variant="error"
        size="sm"
        action={{ label: 'Retry', onClick: () => tree.reload('') }}
      />
    );
  }
  if (!tree.getChildren('')) return <LoadingSpinner size="sm" text="Loading..." />;

  const rows = visibleRows(tree);
  const isVisible = (path: string | null) => rows.some(({ entry }) => entry.path === path);
  const tabStop =
    [focusedPath, tree.selectedPath].find((path) => isVisible(path)) ?? rows[0]?.entry.path;

  const handleKeyDown = (event: KeyboardEvent) => {
    const items = [...event.currentTarget.querySelectorAll<HTMLElement>('[role="treeitem"]')];
    const index = items.indexOf(event.target as HTMLElement);
    if (index < 0 || event.ctrlKey || event.metaKey || event.altKey) return;

    const { entry, level } = rows[index];
    const expanded = tree.isExpanded(entry.path);
    const focus = (next: number) => items[next]?.focus();
    const select = () => tree.selectEntry(entry);
    const action = {
      ArrowDown: () => focus(index + 1),
      ArrowUp: () => focus(index - 1),
      Home: () => focus(0),
      End: () => focus(items.length - 1),
      Enter: select,
      ' ': select,
      ArrowRight: () => {
        if (entry.is_directory && !expanded) select();
        else if (rows[index + 1]?.level > level) focus(index + 1);
      },
      ArrowLeft: () => {
        if (expanded) select();
        else focus(rows.findIndex((row) => row.entry.path === parentOf(entry.path)));
      },
    }[event.key];
    if (!action) return;
    event.preventDefault();
    action();
  };

  const dropZone = (directory: string) =>
    canWrite && {
      onDragOver: (event: DragEvent) => {
        event.preventDefault();
        event.dataTransfer.dropEffect = 'move';
        setDropTarget(directory);
      },
      onDragLeave: (event: DragEvent) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDropTarget(null);
      },
      onDrop: (event: DragEvent) => {
        event.preventDefault();
        setDropTarget(null);
        onMove(event.dataTransfer.getData('text/plain'), directory);
      },
    };

  return (
    <div className="h-full py-1" onContextMenu={(event) => onContextMenu(event, 'root')}>
      <div
        className={cn(
          'mb-1 flex h-7 select-none items-center border-b border-zinc-100 px-2 dark:border-zinc-800',
          dropTarget === '' && 'bg-blue-100 ring-1 ring-blue-400 dark:bg-blue-900/30'
        )}
        {...dropZone('')}
      >
        <span className={cn('truncate text-xs font-medium', theme.text.subtle)}>
          {tree.rootPath || '/'}
        </span>
      </div>

      <div role="tree" aria-label="Stack files" onKeyDown={handleKeyDown}>
        {rows.map(({ entry, level }) => {
          const { name, path, is_directory: isDirectory } = entry;
          const expanded = tree.isExpanded(path);
          const selected = tree.isSelected(path);
          const isDropTarget = dropTarget === path;
          const tabIndex = path === tabStop ? 0 : -1;
          const error = expanded && tree.getError(path);
          return (
            <Fragment key={path}>
              <div
                role="treeitem"
                aria-label={name}
                aria-level={level}
                aria-selected={selected}
                aria-expanded={isDirectory ? expanded : undefined}
                tabIndex={tabIndex}
                onFocus={() => setFocusedPath(path)}
                onClick={() => tree.selectEntry(entry)}
                onContextMenu={(event) => onContextMenu(event, { entry })}
                draggable={canWrite}
                onDragStart={(event) => {
                  event.dataTransfer.setData('text/plain', path);
                  event.dataTransfer.effectAllowed = 'move';
                  showDragLabel(event);
                  setDraggedPath(path);
                }}
                onDragEnd={() => {
                  setDraggedPath(null);
                  setDropTarget(null);
                }}
                {...(isDirectory && dropZone(path))}
                className={cn(
                  'flex h-11 cursor-pointer select-none items-center transition-colors pointer-fine:h-7',
                  'outline-none hover:bg-zinc-100 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-teal-500 dark:hover:bg-zinc-800',
                  path === draggedPath && 'opacity-40',
                  selected && !isDropTarget && theme.intent.info.surface,
                  isDropTarget &&
                    'bg-blue-500/10 ring-2 ring-inset ring-blue-500 dark:bg-blue-500/20'
                )}
                style={indent(level)}
              >
                <span className={cn('flex h-4 w-4 shrink-0 items-center', theme.text.subtle)}>
                  {isDirectory &&
                    (tree.isLoading(path) ? (
                      <ArrowPathIcon className="h-3 w-3 animate-spin" />
                    ) : (
                      <ChevronRightIcon
                        className={cn('h-3 w-3 transition-transform', expanded && 'rotate-90')}
                      />
                    ))}
                </span>
                <span
                  data-drag-label
                  className={cn(
                    'flex min-w-0 flex-1 items-center gap-1.5 text-sm',
                    selected ? cn(theme.intent.info.textStrong, 'font-medium') : theme.text.standard
                  )}
                >
                  <FileIcon
                    fileName={name}
                    isDirectory={isDirectory}
                    className="h-4 w-4 shrink-0"
                  />
                  <span className="truncate" title={name}>
                    {name}
                  </span>
                </span>
                {isDropTarget && (
                  <span className="mx-2 whitespace-nowrap text-xs font-medium text-blue-600 dark:text-blue-400">
                    Move here
                  </span>
                )}
                <button
                  type="button"
                  tabIndex={tabIndex}
                  onClick={(event) => onContextMenu(event, { entry })}
                  aria-label={`Actions for ${name}`}
                  aria-haspopup="menu"
                  className={cn(
                    'mr-1 flex h-11 w-11 shrink-0 items-center justify-center rounded pointer-fine:h-6 pointer-fine:w-6',
                    'hover:bg-zinc-200 dark:hover:bg-zinc-700',
                    theme.text.subtle
                  )}
                >
                  <EllipsisVerticalIcon className="h-4 w-4" />
                </button>
              </div>
              {error && (
                <div
                  role="alert"
                  className={cn('py-1 pr-2 text-xs', theme.text.danger)}
                  style={indent(level + 2)}
                >
                  Could not load this folder: {error}{' '}
                  <button
                    type="button"
                    onClick={() => tree.reload(path)}
                    className={cn('font-medium underline', theme.text.info)}
                  >
                    Retry
                  </button>
                </div>
              )}
              {expanded && !error && tree.getChildren(path)?.length === 0 && (
                <p
                  className={cn('py-1 text-xs italic', theme.text.subtle)}
                  style={indent(level + 2)}
                >
                  Empty folder
                </p>
              )}
            </Fragment>
          );
        })}
      </div>

      {rows.length === 0 && <EmptyState icon={FolderOpenIcon} title="No files found" size="sm" />}
    </div>
  );
}
