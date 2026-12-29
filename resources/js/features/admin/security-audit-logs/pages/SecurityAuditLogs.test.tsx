import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import {
  renderWithApi,
  serverError,
  type ApiRequest,
  type ApiRoutes,
} from '../../../../shared/testing/renderWithApi';
import SecurityAuditLogs from './SecurityAuditLogs';

const BASE = '/api/v1/admin/security-audit-logs';
const LIST = `GET ${BASE}?page=1&per_page=50`;

const entry = {
  id: 1,
  created_at: '2026-12-29T10:00:00Z',
  updated_at: '2026-12-29T10:00:00Z',
  event_type: 'data.exported',
  event_category: 'migration',
  severity: 'critical',
  actor_user_id: 2,
  actor_username: 'alice',
  actor_ip: '10.0.0.9',
  actor_user_agent: 'curl/8',
  target_user_id: null,
  target_type: '',
  target_id: null,
  target_name: '',
  success: true,
  failure_reason: '',
  metadata: '{"filename":"berth-backup.json"}',
  server_id: null,
  stack_name: '',
  session_id: '',
};

const refusal = {
  ...entry,
  id: 2,
  event_type: 'auth.login.failure',
  event_category: 'auth',
  severity: 'high',
  actor_username: 'mallory',
  success: false,
  failure_reason: 'invalid password',
  metadata: '{}',
};

const stats = {
  total_events: 120,
  failed_events: 7,
  events_last_24_hours: 5,
  events_last_7_days: 40,
  events_by_category: { migration: 3, auth: 100, unknown: 17 },
  events_by_severity: { critical: 3, high: 100 },
  recent_event_types: [],
};

const page = (rows: unknown[], number = 1, totalCount = 120) => ({
  body: { success: true, data: rows, meta: { page: number, pageSize: 50, totalCount } },
});
const ok = (data: unknown) => ({ body: { success: true, data } });

const show = (routes: ApiRoutes = {}) =>
  renderWithApi(<SecurityAuditLogs />, {
    [LIST]: page([entry, refusal]),
    [`GET ${BASE}/stats`]: ok(stats),
    [`GET ${BASE}/1`]: ok(entry),
    [`GET ${BASE}/2`]: ok(refusal),
    ...routes,
  });

const lastFilters = (requests: ApiRequest[]) => {
  const lists = requests.filter(({ url }) => url.startsWith(`${BASE}?`));
  return Object.fromEntries(new URLSearchParams(lists[lists.length - 1].url.split('?')[1]));
};
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));

afterEach(cleanup);

describe('SecurityAuditLogs', () => {
  it('lists events and shows the details of the chosen one', async () => {
    show();
    fireEvent.click(await screen.findByText('auth.login.failure'));

    expect(await screen.findByText('invalid password')).toBeTruthy();
    expect(screen.getByText('curl/8')).toBeTruthy();

    fireEvent.click(screen.getByText('data.exported'));
    expect(await screen.findByText(/"filename": "berth-backup.json"/)).toBeTruthy();
    expect(screen.queryByText('invalid password')).toBeNull();

    press('Close');
    expect(screen.queryByText('curl/8')).toBeNull();
  });

  it('filters by any category that has events, then clears', async () => {
    const { requests } = show({
      [`GET ${BASE}?page=1&per_page=50&event_category=migration`]: page([entry], 1, 3),
      [`GET ${BASE}?page=1&per_page=50&event_category=migration&severity=critical`]: page(
        [entry],
        1,
        3
      ),
    });
    await screen.findByText('auth.login.failure');

    press(/^Data Migration\s*3$/);
    await waitFor(() => expect(screen.queryByText('auth.login.failure')).toBeNull());
    press(/^Critical/);
    await waitFor(() =>
      expect(lastFilters(requests)).toEqual({
        page: '1',
        per_page: '50',
        event_category: 'migration',
        severity: 'critical',
      })
    );
    expect(screen.getByText('2 filters active')).toBeTruthy();
    expect(screen.getByRole('button', { name: /^Uncategorised/ })).toBeTruthy();

    press('Clear all filters');
    expect(await screen.findByText('auth.login.failure')).toBeTruthy();
    expect(screen.queryByText(/filters? active/)).toBeNull();
  });

  it('shows only failures from the status chip and returns to the first page', async () => {
    const { requests } = show({
      [`GET ${BASE}?page=2&per_page=50`]: page([entry], 2),
      [`GET ${BASE}?page=1&per_page=50&success=false`]: page([refusal], 1, 7),
    });
    await screen.findByText('data.exported');
    press('Next');
    await waitFor(() => expect(lastFilters(requests).page).toBe('2'));
    await screen.findByText('Page 2 of 3');

    press('7 failed');

    await waitFor(() => expect(screen.queryByText('data.exported')).toBeNull());
    expect(lastFilters(requests)).toEqual({ page: '1', per_page: '50', success: 'false' });
  });

  it('sends the search and the date range', async () => {
    const start = new Date('2026-12-01T08:30').toISOString();
    const query = new URLSearchParams({
      page: '1',
      per_page: '50',
      search: 'mal',
      start_date: start,
    });
    const { requests } = show({
      [`GET ${BASE}?page=1&per_page=50&search=mal`]: page([refusal], 1, 1),
      [`GET ${BASE}?${query}`]: page([], 1, 0),
    });
    await screen.findByText('data.exported');
    fireEvent.change(screen.getByPlaceholderText('Search events...'), { target: { value: 'mal' } });
    await waitFor(() => expect(screen.queryByText('data.exported')).toBeNull());
    fireEvent.change(screen.getByLabelText('From'), { target: { value: '2026-12-01T08:30' } });

    expect(await screen.findByText('No events match the current filters.')).toBeTruthy();
    expect(lastFilters(requests)).toEqual(Object.fromEntries(query));
  });

  it('never reports an empty log when it could not be loaded', async () => {
    let broken = true;
    show({
      [LIST]: () => (broken ? serverError(500, 'Failed to fetch logs') : page([entry])),
    });

    expect(await screen.findByText('Failed to fetch logs')).toBeTruthy();
    expect(screen.queryByText('No security events found')).toBeNull();

    broken = false;
    press('Try Again');
    expect(await screen.findByText('data.exported')).toBeTruthy();
  });

  it('refreshes the events and the counts', async () => {
    const { requests } = show();
    await screen.findByText('data.exported');
    const loads = (url: string) => requests.filter((request) => request.url === url).length;
    press('Refresh');

    await waitFor(() => expect(loads(`${BASE}?page=1&per_page=50`)).toBe(2));
    expect(loads(`${BASE}/stats`)).toBe(2);
  });
});
