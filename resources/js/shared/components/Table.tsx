import {
  Fragment,
  isValidElement,
  useMemo,
  useState,
  type ComponentType,
  type ReactElement,
  type ReactNode,
} from 'react';
import { ChevronDownIcon, ChevronUpDownIcon, ChevronUpIcon } from '@heroicons/react/20/solid';
import { cn } from '../utils/cn';
import { theme } from '../theme';
import { Button } from './Button';
import { useIsDesktop } from '../hooks/useMediaQuery';
import type { RowAction } from '../utils/rowActions';
import {
  filterRows,
  initialDirectionFor,
  sortRows,
  type SortDirection,
  type SortValue,
} from '../utils/tableRows';

export interface Column<T> {
  header: string;
  key?: string;
  value?: (item: T) => SortValue;
  render?: (item: T) => ReactNode;
  note?: (item: T) => ReactNode;
  mono?: boolean;
  hidden?: boolean;
}

interface TableProps<T> {
  data: T[];
  columns: Column<T>[];
  keyExtractor: (item: T) => string;
  actions?: (item: T) => (RowAction | ReactElement | false)[];
  onRowClick?: (item: T) => void;
  selectedKey?: string;
  emptyMessage?: string;
  emptyIcon?: ComponentType<{ className?: string }>;
  renderCard?: (item: T) => ReactNode;
  defaultSortKey?: string;
  searchValue?: (item: T) => string;
  searchPlaceholder?: string;
  framed?: boolean;
}

interface SortState {
  key: string;
  direction: SortDirection;
}

const keyOf = <T,>(column: Column<T>) => column.key ?? column.header;

const contentOf = <T,>(column: Column<T>, item: T): ReactNode =>
  (column.render ? column.render(item) : column.value?.(item)) ?? 'n/a';

const isText = (content: unknown) => typeof content === 'string' || typeof content === 'number';

const visibleText = <T,>(columns: Column<T>[], item: T) =>
  columns
    .flatMap((column) => {
      const content = contentOf(column, item);
      const value = column.value?.(item);
      return [isText(content) ? content : typeof value === 'string' && value, column.note?.(item)];
    })
    .filter(isText)
    .join(' ');

function cell<T>(column: Column<T>, item: T, isTitle: boolean) {
  const note = column.note?.(item);
  return (
    <>
      <div
        className={cn(
          column.mono && 'font-mono',
          column.mono && !isTitle ? 'text-xs' : 'text-sm',
          isTitle ? cn('font-medium', theme.text.strong) : theme.text.muted
        )}
      >
        {contentOf(column, item)}
      </div>
      {note && <div className={cn('mt-0.5 text-xs', theme.text.subtle)}>{note}</div>}
    </>
  );
}

const controlStyle =
  'min-h-[44px] rounded-lg border border-zinc-300 bg-white text-sm text-zinc-900 placeholder:text-zinc-400 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100';

export function Table<T>({
  data,
  columns,
  keyExtractor,
  actions,
  onRowClick,
  selectedKey,
  emptyMessage = 'No data available',
  emptyIcon: EmptyIcon,
  renderCard,
  defaultSortKey,
  searchValue,
  searchPlaceholder,
  framed = true,
}: TableProps<T>) {
  const isDesktop = useIsDesktop();
  const [query, setQuery] = useState('');
  const [chosenSort, setSort] = useState<SortState | null>(null);

  const shownColumns = columns.filter((column) => !column.hidden);
  const sortableColumns = columns.filter((column) => column.value);

  const sortBy = (key: string | undefined): SortState | null => {
    const value = columns.find((column) => keyOf(column) === key)?.value;
    return key && value ? { key, direction: initialDirectionFor(data, value) } : null;
  };
  const sort = chosenSort ?? sortBy(defaultSortKey);
  const reversed = sort && {
    key: sort.key,
    direction: sort.direction === 'asc' ? ('desc' as const) : ('asc' as const),
  };
  const sortKey = sort?.key;
  const direction = sort?.direction;

  const rows = useMemo(() => {
    const matched = filterRows(data, searchValue ?? ((item) => visibleText(columns, item)), query);
    const value = columns.find((column) => keyOf(column) === sortKey)?.value;
    return value && direction ? sortRows(matched, value, direction) : matched;
  }, [data, columns, searchValue, query, sortKey, direction]);

  const frame = framed ? theme.table.panel : undefined;

  if (data.length === 0) {
    return (
      <div className={cn('py-12 text-center', theme.text.muted, frame)}>
        {EmptyIcon && <EmptyIcon className={cn('mx-auto mb-4 h-12 w-12', theme.text.info)} />}
        <p>{emptyMessage}</p>
      </div>
    );
  }

  const actionButtons = (item: T) => {
    const offered = actions!(item).filter((action) => action !== false);
    return (
      <div
        className={cn(
          'flex flex-wrap items-center gap-2 lg:justify-end',
          offered.length > 2 && 'lg:min-w-[18.5rem]'
        )}
      >
        {offered.map((action) => {
          if (isValidElement(action)) return action;
          const { label, ...button } = action as RowAction;
          return (
            <Button
              key={label}
              {...button}
              aria-label={`${label} ${columns[0].value?.(item) ?? ''}`.trim()}
            >
              {label}
            </Button>
          );
        })}
      </div>
    );
  };

  const columnCard = (item: T) => (
    <div className="space-y-3">
      <div className="wrap-anywhere">{cell(shownColumns[0], item, true)}</div>
      <dl className="grid grid-cols-[auto_minmax(0,1fr)] items-baseline gap-x-4 gap-y-2">
        {shownColumns.slice(1).map(
          (column) =>
            contentOf(column, item) !== '' && (
              <Fragment key={keyOf(column)}>
                <dt className={cn('text-xs', theme.text.subtle)}>{column.header}</dt>
                <dd className="wrap-anywhere">{cell(column, item, false)}</dd>
              </Fragment>
            )
        )}
      </dl>
      {actions && actionButtons(item)}
    </div>
  );

  const searchable = searchValue || searchPlaceholder;
  const controls = (searchable || (!isDesktop && sortableColumns.length > 0)) && (
    <div className="flex flex-wrap items-center gap-2 border-b border-zinc-200 px-3 py-2 dark:border-zinc-800">
      {searchable && (
        <input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder={searchPlaceholder ?? 'Search'}
          aria-label={searchPlaceholder ?? 'Search'}
          className={cn('flex-1 px-3', controlStyle)}
        />
      )}
      {query.trim() !== '' && (
        <span className={cn('whitespace-nowrap text-sm', theme.text.muted)}>
          {rows.length} of {data.length}
        </span>
      )}
      {!isDesktop && sortableColumns.length > 0 && (
        <div className="flex items-center gap-2">
          <select
            value={sort?.key ?? ''}
            onChange={(event) => setSort(sortBy(event.target.value))}
            aria-label="Sort by"
            className={cn('px-2', controlStyle)}
          >
            <option value="">Sort by</option>
            {sortableColumns.map((column) => (
              <option key={keyOf(column)} value={keyOf(column)}>
                {column.header}
              </option>
            ))}
          </select>
          {sort && (
            <button
              type="button"
              onClick={() => setSort(reversed)}
              aria-label={sort.direction === 'asc' ? 'Sort descending' : 'Sort ascending'}
              className={cn('flex min-w-[44px] items-center justify-center', controlStyle)}
            >
              {sort.direction === 'asc' ? (
                <ChevronUpIcon className="h-4 w-4" />
              ) : (
                <ChevronDownIcon className="h-4 w-4" />
              )}
            </button>
          )}
        </div>
      )}
    </div>
  );

  if (rows.length === 0) {
    return (
      <div className={frame}>
        {controls}
        <p className={cn('py-12 text-center', theme.text.muted)}>
          No matches for &ldquo;{query.trim()}&rdquo;
        </p>
      </div>
    );
  }

  if (!isDesktop) {
    return (
      <div className={frame}>
        {controls}
        <ul className="space-y-2 p-3">
          {rows.map((item) => (
            <li
              key={keyExtractor(item)}
              onClick={() => onRowClick?.(item)}
              className={cn(
                'rounded-lg border border-zinc-200 bg-white p-3 dark:border-zinc-700 dark:bg-zinc-900',
                onRowClick && 'cursor-pointer hover:bg-zinc-50 dark:hover:bg-zinc-800/50'
              )}
            >
              {(renderCard ?? columnCard)(item)}
            </li>
          ))}
        </ul>
      </div>
    );
  }

  return (
    <div className={frame}>
      {controls}
      <div className="overflow-x-auto">
        <table className="min-w-full divide-y divide-slate-200 dark:divide-slate-800">
          <thead className={theme.table.head}>
            <tr>
              {shownColumns.map((column) => {
                const key = keyOf(column);
                const active = sort?.key === key ? sort.direction : undefined;
                const SortIcon =
                  active === 'asc'
                    ? ChevronUpIcon
                    : active === 'desc'
                      ? ChevronDownIcon
                      : ChevronUpDownIcon;
                return (
                  <th
                    key={key}
                    className={theme.table.headCell}
                    aria-sort={active && (active === 'asc' ? 'ascending' : 'descending')}
                  >
                    {column.value ? (
                      <button
                        type="button"
                        onClick={() => setSort(active ? reversed : sortBy(key))}
                        className="inline-flex items-center gap-1 hover:underline"
                      >
                        {column.header}
                        <SortIcon className={cn('h-3.5 w-3.5', !active && 'opacity-40')} />
                      </button>
                    ) : (
                      column.header
                    )}
                  </th>
                );
              })}
              {actions && <th className={theme.table.headCell} aria-label="Actions" />}
            </tr>
          </thead>
          <tbody
            className={cn(theme.table.body, 'divide-y divide-slate-200 dark:divide-slate-800')}
          >
            {rows.map((item) => (
              <tr
                key={keyExtractor(item)}
                onClick={() => onRowClick?.(item)}
                className={cn(
                  'transition-colors',
                  keyExtractor(item) === selectedKey
                    ? 'bg-teal-50 dark:bg-teal-900/20'
                    : 'hover:bg-slate-50 dark:hover:bg-slate-800/50',
                  onRowClick && 'cursor-pointer'
                )}
              >
                {shownColumns.map((column, index) => (
                  <td key={keyOf(column)} className={theme.table.cell}>
                    {cell(column, item, index === 0)}
                  </td>
                ))}
                {actions && <td className={theme.table.cell}>{actionButtons(item)}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
