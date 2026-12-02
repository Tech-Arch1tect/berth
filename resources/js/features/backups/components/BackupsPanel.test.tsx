import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';

import { BackupsPanel } from './BackupsPanel';
import type { ListResponse, RunSummary } from '../../../api/generated/models';

const server: { pages: Record<number, ListResponse>; loading: boolean } = {
  pages: {},
  loading: false,
};

vi.mock('../../../api/generated/backups/backups', () => ({
  useGetApiV1ServersServeridStacksStacknameBackups: (
    _serverid: number,
    _stackname: string,
    params: { offset: number }
  ) => ({
    data: server.loading ? undefined : { data: server.pages[params.offset] },
    isLoading: server.loading,
    isFetching: false,
    isError: false,
    error: null,
    refetch: vi.fn(),
  }),
  useGetApiV1ServersServeridStacksStacknameBackupsBackupid: () => ({ data: undefined }),
  useDeleteApiV1ServersServeridStacksStacknameBackupsBackupid: () => ({
    mutate: vi.fn(),
    isPending: false,
  }),
  usePostApiV1ServersServeridStacksStacknameBackupsRebuild: () => ({
    mutate: vi.fn(),
    isPending: false,
  }),
}));

vi.mock('../../operations/hooks/useOperations', () => ({
  useOperations: () => ({
    operationStatus: { isRunning: false },
    startOperation: vi.fn(),
    error: null,
  }),
}));

afterEach(cleanup);

function run(id: string, status: string, size: number, repoSize?: number): RunSummary {
  return {
    id,
    status,
    size_bytes: size,
    added_bytes: 0,
    component_count: 1,
    components_with_errors: 0,
    repo_size_bytes: repoSize,
    stack_name: 'app',
    started_at: '2026-11-01T10:00:00Z',
  };
}

function listing(runs: RunSummary[]): ListResponse {
  return { configured: true, enabled: true, runs, total: 25 };
}

const firstPage = listing([
  run('newest', 'completed', 3 * 1024, 10 * 1024 * 1024),
  run('older', 'completed', 1024),
]);
const secondPage = listing([run('ancient', 'failed', 7 * 1024, 2 * 1024 * 1024)]);

const panel = (
  <BackupsPanel
    serverid={1}
    stackname="app"
    canManage
    canRestore
    canStopStack
    canWriteFiles
    canManageSecrets
    canBrowseFiles
  />
);
const figure = (label: string) =>
  screen.getByText(label, { exact: false }).previousElementSibling?.textContent;

beforeEach(() => {
  server.pages = { 0: firstPage, 20: secondPage };
  server.loading = false;
  window.matchMedia = vi.fn().mockReturnValue({
    matches: false,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  });
});

describe('BackupsPanel headline', () => {
  it('summarises the newest backup from the first page', () => {
    render(panel);
    expect(screen.getByText('Last backup · completed')).toBeTruthy();
    expect(figure('Data size at last backup')).toBe('3 KiB');
    expect(figure('Total backup size on disk')).toBe('10 MiB');
  });

  it('keeps summarising the newest backup while browsing older pages', () => {
    render(panel);
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(screen.getByText('Page 2 of 2')).toBeTruthy();
    expect(screen.getByText('Last backup · completed')).toBeTruthy();
    expect(figure('Data size at last backup')).toBe('3 KiB');
    expect(figure('Total backup size on disk')).toBe('10 MiB');
  });

  it('shows no last backup while the first page is still loading', () => {
    server.loading = true;
    render(panel);
    expect(figure('Data size at last backup')).toBe('n/a');
    expect(screen.getByText('Never')).toBeTruthy();
  });

  it('updates when the first page is refreshed with a newer backup', () => {
    const { rerender } = render(panel);
    server.pages = {
      ...server.pages,
      0: listing([run('latest', 'running', 5 * 1024, 11 * 1024 * 1024), ...firstPage.runs]),
    };
    rerender(
      <BackupsPanel
        serverid={1}
        stackname="app"
        canManage
        canRestore
        canStopStack
        canWriteFiles
        canManageSecrets
        canBrowseFiles
      />
    );
    expect(screen.getByText('Last backup · running')).toBeTruthy();
    expect(figure('Data size at last backup')).toBe('5 KiB');
  });

  it('shows no last backup when the stack has none', () => {
    server.pages = { 0: listing([]) };
    render(panel);
    expect(screen.getByText('Never')).toBeTruthy();
    expect(figure('Total backup size on disk')).toBe('n/a');
  });
});
