import { useState } from 'react';
import { Button } from '../../../../shared/components/Button';
import { FilterGroup, FilterOptions } from '../../../../shared/components/FilterOptions';
import { LogBrowser } from '../../../../shared/components/LogBrowser';
import type { RecordListColumn } from '../../../../shared/components/RecordList';
import { TextField } from '../../../../shared/components/TextField';
import { useDebounced } from '../../../../shared/hooks/useDebounced';
import { useDocumentTitle } from '../../../../shared/hooks/useDocumentTitle';
import { cn } from '../../../../shared/utils/cn';
import { theme } from '../../../../shared/theme';
import {
  useGetApiV1AdminSecurityAuditLogs,
  useGetApiV1AdminSecurityAuditLogsStats,
} from '../../../../api/generated/admin/admin';
import type { SecurityAuditLogInfo } from '../../../../api/generated/models';
import { AuditDetail } from '../components/AuditDetail';
import { CategoryBadge, OutcomeBadge, SeverityBadge } from '../components/badges';
import { categoryOptions } from '../categories';

const PAGE_SIZE = 50;
const DAY = 24 * 60 * 60 * 1000;
const NO_FILTERS = { search: '', category: '', severity: '', success: '', from: '', to: '' };

type Filters = typeof NO_FILTERS;

const SEVERITIES = [
  { value: 'critical', label: 'Critical' },
  { value: 'high', label: 'High' },
  { value: 'medium', label: 'Medium' },
  { value: 'low', label: 'Low' },
];

function datetimeLocalValue(msAgo: number) {
  const date = new Date(Date.now() - msAgo);
  date.setMinutes(date.getMinutes() - date.getTimezoneOffset());
  return date.toISOString().slice(0, 16);
}

const isoTime = (local: string) => (local ? new Date(local).toISOString() : undefined);

const columns: RecordListColumn<SecurityAuditLogInfo>[] = [
  {
    key: 'time',
    header: 'Time',
    render: (log) => (
      <span className={cn('text-sm', theme.text.standard)}>
        {new Date(log.created_at).toLocaleString()}
      </span>
    ),
  },
  {
    key: 'event',
    header: 'Event',
    render: (log) => <span className={cn('font-medium', theme.text.strong)}>{log.event_type}</span>,
  },
  {
    key: 'category',
    header: 'Category',
    render: (log) => <CategoryBadge category={log.event_category} />,
  },
  {
    key: 'severity',
    header: 'Severity',
    render: (log) => <SeverityBadge severity={log.severity} />,
  },
  {
    key: 'actor',
    header: 'Actor',
    render: (log) => <span className={theme.text.standard}>{log.actor_username || 'n/a'}</span>,
  },
  {
    key: 'target',
    header: 'Target',
    render: (log) => <span className={theme.text.standard}>{log.target_name || 'n/a'}</span>,
  },
  {
    key: 'status',
    header: 'Status',
    render: (log) => <OutcomeBadge success={log.success} />,
  },
  {
    key: 'ip',
    header: 'IP',
    render: (log) => (
      <span className={cn('font-mono text-sm', theme.text.muted)}>{log.actor_ip}</span>
    ),
  },
];

const renderCard = (log: SecurityAuditLogInfo) => (
  <div className="space-y-1.5">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <span className={cn('font-medium', theme.text.strong)}>{log.event_type}</span>
      <OutcomeBadge success={log.success} />
    </div>
    <div className="flex flex-wrap items-center gap-1.5">
      <SeverityBadge severity={log.severity} />
      <CategoryBadge category={log.event_category} />
    </div>
    {(log.actor_username || log.target_name) && (
      <div className={cn('text-sm', theme.text.standard)}>
        {log.actor_username || 'n/a'}
        {log.target_name && ` → ${log.target_name}`}
      </div>
    )}
    <div className={cn('text-xs', theme.text.subtle)}>
      {new Date(log.created_at).toLocaleString()}
      {log.actor_ip && <span className="font-mono"> · {log.actor_ip}</span>}
    </div>
  </div>
);

export default function SecurityAuditLogs() {
  useDocumentTitle('Security Audit Logs');
  const [page, setPage] = useState(1);
  const [filters, setFilters] = useState<Filters>(NO_FILTERS);
  const change = (values: Partial<Filters>) => {
    setFilters((current) => ({ ...current, ...values }));
    setPage(1);
  };

  const search = useDebounced(filters.search, 300);
  const query = useGetApiV1AdminSecurityAuditLogs(
    {
      page,
      per_page: PAGE_SIZE,
      search: search || undefined,
      event_category: filters.category || undefined,
      severity: filters.severity || undefined,
      success: filters.success || undefined,
      start_date: isoTime(filters.from),
      end_date: isoTime(filters.to),
    },
    { query: { staleTime: 30_000 } }
  );
  const statsQuery = useGetApiV1AdminSecurityAuditLogsStats({ query: { staleTime: 60_000 } });
  const stats = statsQuery.data?.data;

  const recent = [
    { label: 'Last 24 hours', age: DAY, count: stats?.events_last_24_hours },
    { label: 'Last 7 days', age: 7 * DAY, count: stats?.events_last_7_days },
  ];

  return (
    <LogBrowser
      title="Security Audit Logs"
      subtitle="Monitor and review security-relevant events"
      noun="events"
      emptyDescription="Security-relevant events will appear here as they occur."
      query={query}
      onRefresh={() => {
        void query.refetch();
        void statsQuery.refetch();
      }}
      search={filters.search}
      onSearchChange={(value) => change({ search: value })}
      chips={
        stats && [
          { value: '', label: 'all', count: stats.total_events },
          {
            value: 'true',
            label: 'ok',
            count: stats.total_events - stats.failed_events,
            tone: 'success',
          },
          { value: 'false', label: 'failed', count: stats.failed_events, tone: 'danger' },
        ]
      }
      selectedChip={filters.success}
      onChipChange={(success) => change({ success })}
      activeFilterCount={Object.values(filters).filter(Boolean).length}
      onClearFilters={() => change(NO_FILTERS)}
      page={page}
      pageSize={PAGE_SIZE}
      onPageChange={setPage}
      columns={columns}
      renderCard={renderCard}
      detailTitle="Event Details"
      renderDetail={(log) => <AuditDetail log={log} />}
      filters={
        <>
          <FilterOptions
            title="Severity"
            options={[
              { value: '', label: 'All severities' },
              ...SEVERITIES.map((severity) => ({
                ...severity,
                count: stats && (stats.events_by_severity[severity.value] ?? 0),
              })),
            ]}
            selected={filters.severity}
            onSelect={(severity) => change({ severity })}
          />
          <FilterOptions
            title="Category"
            options={[
              { value: '', label: 'All categories' },
              ...categoryOptions(stats?.events_by_category, filters.category),
            ]}
            selected={filters.category}
            onSelect={(category) => change({ category })}
          />
          <FilterGroup title="Date range">
            <div className="space-y-3">
              <div className="flex gap-2">
                {recent.map(({ label, age, count }) => (
                  <Button
                    key={label}
                    className="flex-1 px-2 text-xs"
                    onClick={() => change({ from: datetimeLocalValue(age), to: '' })}
                  >
                    {count === undefined ? label : `${label} (${count.toLocaleString()})`}
                  </Button>
                ))}
              </div>
              <TextField
                label="From"
                type="datetime-local"
                value={filters.from}
                onChange={(from) => change({ from })}
              />
              <TextField
                label="To"
                type="datetime-local"
                value={filters.to}
                onChange={(to) => change({ to })}
              />
            </div>
          </FilterGroup>
        </>
      }
    />
  );
}
