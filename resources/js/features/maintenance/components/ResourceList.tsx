import { Link, type LinkProps } from '@tanstack/react-router';
import { TrashIcon } from '@heroicons/react/24/outline';
import { ApiError } from '../../../api/client';
import {
  deleteApiV1ServersServeridMaintenanceResource,
  getGetApiV1ServersServeridMaintenanceInfoQueryKey,
} from '../../../api/generated/maintenance/maintenance';
import type { MaintenanceInfo } from '../../../api/generated/models';
import { useGetApiV1ServersServeridStacks } from '../../../api/generated/stacks/stacks';
import { Banner } from '../../../shared/components/Banner';
import { Button } from '../../../shared/components/Button';
import { ConfirmationModal } from '../../../shared/components/ConfirmationModal';
import { CopyButton } from '../../../shared/components/CopyButton';
import { DetailPane, DetailPanel } from '../../../shared/components/DetailPane';
import { KeyValueCard, Rows, Section, Tag } from '../../../shared/components/Details';
import { FilterChip } from '../../../shared/components/FilterChip';
import { Table, type Column } from '../../../shared/components/Table';
import { useDeleteConfirm } from '../../../shared/hooks/useDeleteConfirm';
import { theme } from '../../../shared/theme';
import { cn } from '../../../shared/utils/cn';
import { STATE_LABELS, type Kind, type MaintenanceSearch, type State } from '../maintenanceSearch';
import { KIND_INFO, isComposeLabel, relatedTo, stackOf, type Entry } from '../resources';

interface ResourceListProps {
  serverid: number;
  kind: Kind;
  info: MaintenanceInfo;
  search: MaintenanceSearch;
  onSearch: (change: Partial<MaintenanceSearch>) => void;
  linkTo: (search: MaintenanceSearch) => LinkProps;
  canWrite: boolean;
}

export function ResourceList({
  serverid,
  kind,
  info,
  search,
  onSearch,
  linkTo,
  canWrite,
}: ResourceListProps) {
  const { label, noun, hasStack = false, deletable, defaultSort, entries } = KIND_INFO[kind];
  const all = entries(info);
  const states = (Object.keys(STATE_LABELS) as State[])
    .map((state) => ({ state, count: all.filter((entry) => entry.states.includes(state)).length }))
    .filter(({ count }) => count > 0);
  const show = states.find(({ state }) => state === search.show)?.state;
  const selected = all.find(({ id }) => id === search.item);
  const stacks = useGetApiV1ServersServeridStacks(serverid, { query: { enabled: hasStack } });
  const knownStacks = stacks.data?.data?.stacks ?? [];

  const deletion = useDeleteConfirm<Entry>({
    title: `Delete ${noun}`,
    message: (entry) => {
      const stack = stackOf(entry);
      return `Delete the ${noun} ${entry.name}${stack ? ` of the stack ${stack}` : ''}?${kind === 'volumes' ? ' Its data is lost.' : ''}`;
    },
    remove: async ({ id }) => {
      const { data } = await deleteApiV1ServersServeridMaintenanceResource(serverid, {
        type: noun,
        id,
      });
      if (data?.error) throw new ApiError(200, { error: { message: data.error } });
    },
    invalidate: [getGetApiV1ServersServeridMaintenanceInfoQueryKey(serverid)],
    failure: `The ${noun} could not be deleted.`,
  });

  const stackLink = (entry: Entry) => {
    const stack = stackOf(entry);
    if (!stack || !knownStacks.some(({ name }) => name === stack)) return stack;
    return (
      <Link
        to="/servers/$serverid/stacks/$stackname"
        params={{ serverid: String(serverid), stackname: stack }}
        onClick={(event) => event.stopPropagation()}
        className={cn('hover:underline', theme.text.info)}
      >
        {stack}
      </Link>
    );
  };

  const nameButton = ({ name }: Entry) => (
    <button
      type="button"
      className={cn(
        'min-w-32 max-w-xs whitespace-normal text-left text-sm font-medium [overflow-wrap:anywhere] hover:underline',
        theme.text.strong
      )}
    >
      {name}
    </button>
  );

  const status = ({ status: { label, tone, note } }: Entry) => (
    <span className="inline-flex flex-wrap items-center gap-2 whitespace-normal">
      <Tag tone={tone}>{label}</Tag>
      {note && <span className={cn('text-xs', theme.text.muted)}>{note}</span>}
    </span>
  );

  const deleteButton = (entry: Entry) =>
    !entry.deletionBlocked && (
      <button
        type="button"
        onClick={(event) => {
          event.stopPropagation();
          deletion.ask(entry);
        }}
        aria-label={`Delete ${noun} ${entry.name}`}
        className={cn(
          'flex h-11 w-11 items-center justify-center rounded-lg hover:bg-rose-50 dark:hover:bg-rose-900/20',
          theme.text.danger
        )}
      >
        <TrashIcon className="h-4 w-4" />
      </button>
    );

  const columns: Column<Entry>[] = [
    { key: 'Name', header: 'Name', sortValue: ({ name }) => name, render: nameButton },
    ...(hasStack
      ? [
          {
            key: 'Stack',
            header: 'Stack',
            hidden: !!selected,
            sortValue: stackOf,
            render: stackLink,
          },
        ]
      : []),
    ...(all[0]?.cells ?? []).map(([header], index) => ({
      key: header,
      header,
      hidden: !!selected && header !== 'Size',
      sortValue: ({ cells }: Entry) => cells[index][2],
      render: ({ cells }: Entry) => cells[index][1],
    })),
    {
      key: 'Status',
      header: 'Status',
      sortValue: (entry) => entry.status.label,
      render: status,
    },
    {
      key: 'delete',
      header: '',
      hidden: !!selected || !canWrite || !deletable,
      render: deleteButton,
    },
  ];

  const card = (entry: Entry) => {
    const stack = stackOf(entry);
    const facts = entry.cells.map(([header, text]) =>
      header === 'Size' ? text : `${header.toLowerCase()} ${text}`
    );
    return (
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 space-y-1">
          {nameButton(entry)}
          <div>{status(entry)}</div>
          <p className={cn('break-words text-xs', theme.text.muted)}>
            {[...(stack ? [`stack ${stack}`] : []), ...facts].join(' · ')}
          </p>
        </div>
        {canWrite && deletable && deleteButton(entry)}
      </div>
    );
  };

  const related = selected
    ? relatedTo(info, kind, selected).filter(({ items }) => items.length > 0)
    : [];
  const labels = Object.entries(selected?.labels ?? {});
  const composeLabels = labels.filter(([name]) => isComposeLabel(name));

  return (
    <div className="space-y-4">
      {deletion.error && <Banner tone="danger">{deletion.error}</Banner>}
      {states.length > 0 && (
        <div className="flex flex-wrap gap-2">
          <FilterChip active={!show} onClick={() => onSearch({ show: undefined })}>
            {`${all.length} all`}
          </FilterChip>
          {states.map(({ state, count }) => (
            <FilterChip
              key={state}
              tone={state === 'unhealthy' ? 'danger' : undefined}
              active={show === state}
              onClick={() => onSearch({ show: show === state ? undefined : state })}
            >
              {`${count} ${STATE_LABELS[state]}`}
            </FilterChip>
          ))}
        </div>
      )}
      <div className="flex items-start gap-4">
        <div className={cn('min-w-0 flex-1', theme.table.panel)}>
          <Table<Entry>
            data={show ? all.filter((entry) => entry.states.includes(show)) : all}
            keyExtractor={({ id }) => id}
            selectedKey={selected?.id}
            onRowClick={({ id }) => onSearch({ item: id === selected?.id ? undefined : id })}
            emptyMessage={`No ${label.toLowerCase()} on this server`}
            defaultSortKey={defaultSort}
            searchValue={({ id, name, cells, labels }) =>
              [
                id,
                name,
                ...cells.map(([, text]) => text),
                ...Object.entries(labels ?? {}).flat(),
              ].join(' ')
            }
            searchPlaceholder={hasStack ? 'Search by name, stack or label' : 'Search by name or ID'}
            columns={columns}
            renderCard={card}
          />
        </div>
        {selected && (
          <DetailPane
            onClose={() => onSearch({ item: undefined })}
            className="sticky top-0 flex max-h-[calc(100vh-6rem)] rounded-lg border-y border-r border-zinc-200 dark:border-zinc-700"
          >
            <DetailPanel
              title={`${noun.charAt(0).toUpperCase()}${noun.slice(1)} details`}
              onClose={() => onSearch({ item: undefined })}
            >
              <div className="space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <h3 className={cn('min-w-0 break-all font-medium', theme.text.strong)}>
                    {selected.name}
                  </h3>
                  <CopyButton text={selected.name} label="Copy name" />
                </div>
                {status(selected)}
                <Rows
                  values={{
                    Stack: stackLink(selected),
                    ...Object.fromEntries(
                      selected.cells.filter(([header]) =>
                        related.every(({ title }) => title !== header)
                      )
                    ),
                    ...selected.facts,
                  }}
                />
                {related.map(({ title, kind: tab, items }) => (
                  <Section key={title} title={title}>
                    <ul>
                      {items.map(({ id, name }) => (
                        <li key={id}>
                          <Link
                            {...linkTo({ tab, item: id })}
                            className={cn(
                              'flex min-h-[44px] items-center break-all text-sm hover:underline',
                              theme.text.info
                            )}
                          >
                            {name}
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </Section>
                ))}
                {deletable &&
                  (selected.deletionBlocked ? (
                    <p className={cn('text-sm', theme.text.muted)}>{selected.deletionBlocked}</p>
                  ) : (
                    canWrite && (
                      <Button
                        tone="danger"
                        icon={TrashIcon}
                        onClick={() => deletion.ask(selected)}
                        aria-label={`Delete ${noun} ${selected.name}`}
                      >
                        Delete
                      </Button>
                    )
                  ))}
                <KeyValueCard
                  title="Labels"
                  values={Object.fromEntries(labels.filter(([name]) => !isComposeLabel(name)))}
                />
                {composeLabels.length > 0 && (
                  <details>
                    <summary className={cn('cursor-pointer py-3 text-sm', theme.text.muted)}>
                      {`${composeLabels.length} ${composeLabels.length === 1 ? 'label' : 'labels'} from Compose`}
                    </summary>
                    <KeyValueCard values={Object.fromEntries(composeLabels)} />
                  </details>
                )}
              </div>
            </DetailPanel>
          </DetailPane>
        )}
      </div>
      <ConfirmationModal {...deletion.dialog} />
    </div>
  );
}
