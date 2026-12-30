import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import type { ContainerStats, StackStats as StackStatsData } from '../../../api/generated/models';
import { StackStats } from './StackStats';

afterEach(cleanup);

const unmeasured: ContainerStats = {
  name: '',
  service_name: '',
  state: 'running',
  started_at: null,
  cpu_usage_cores: null,
  cpu_limit_cores: null,
  cpu_percent_of_limit: null,
  cpu_percent_of_host: null,
  cpu_throttled_percent: null,
  cpu_user_seconds: null,
  cpu_system_seconds: null,
  memory_working_set_bytes: null,
  memory_current_bytes: null,
  memory_anon_bytes: null,
  memory_file_bytes: null,
  memory_inactive_file_bytes: null,
  memory_swap_bytes: null,
  memory_peak_bytes: null,
  memory_limit_bytes: null,
  memory_percent_of_limit: null,
  memory_percent_of_host: null,
  oom_kills: null,
  memory_limit_hits: null,
  page_faults: null,
  page_major_faults: null,
  network_rx_bytes: null,
  network_tx_bytes: null,
  network_rx_packets: null,
  network_tx_packets: null,
  network_rx_bytes_per_second: null,
  network_tx_bytes_per_second: null,
  block_read_bytes: null,
  block_write_bytes: null,
  block_read_ops: null,
  block_write_ops: null,
  block_read_bytes_per_second: null,
  block_write_bytes_per_second: null,
};

const stats = (containers: ContainerStats[]): StackStatsData => ({
  stack_name: 'app',
  collected_at: '2026-12-05T10:00:00Z',
  sample_window_seconds: 1,
  host: {
    memory_total_bytes: 8 * 1024 ** 3,
    memory_available_bytes: 4 * 1024 ** 3,
    cpu_cores: 4,
    load_1: 0.5,
    load_5: null,
    load_15: null,
  },
  containers,
});

const expand = (service: string) => {
  const button = screen.getByRole('button', { name: `Details of ${service}` });
  fireEvent.click(button);
  return button.closest('li') as HTMLElement;
};

const detail = (row: HTMLElement, panel: string, label: string) => {
  const heading = within(row).getByRole('heading', { name: panel });
  const rowLabel = within(heading.parentElement as HTMLElement).getByText(label);
  return rowLabel.nextElementSibling?.textContent;
};

describe('StackStats', () => {
  it('shows a set limit, an absent limit and an unmeasured limit differently', () => {
    render(
      <StackStats
        isLoading={false}
        onSelect={vi.fn()}
        stats={stats([
          {
            ...unmeasured,
            name: 'app-limited-1',
            service_name: 'limited',
            cpu_usage_cores: 0.25,
            cpu_limit_cores: 0.5,
            cpu_percent_of_limit: 50,
            cpu_user_seconds: 2.5,
            cpu_system_seconds: 0,
            memory_working_set_bytes: 1024,
            memory_limit_bytes: 4096,
            memory_percent_of_limit: 25,
          },
          {
            ...unmeasured,
            name: 'app-open-1',
            service_name: 'open',
            cpu_usage_cores: 0.1,
            cpu_percent_of_host: 2.5,
            cpu_user_seconds: 1,
            cpu_system_seconds: 1,
            memory_working_set_bytes: 1024,
            memory_percent_of_host: 1.5,
          },
          { ...unmeasured, name: 'app-unread-1', service_name: 'unread' },
        ])}
      />
    );

    expect(screen.getByText('50% of its 0.5 core limit')).toBeTruthy();
    expect(screen.getByText('25% of 4 KiB')).toBeTruthy();
    expect(screen.getByText('no limit, 2.5% of host')).toBeTruthy();
    expect(screen.getByText('no limit, 1.5% of host')).toBeTruthy();
    expect(screen.queryByText('no limit, n/a of host')).toBeNull();

    const limited = expand('limited');
    expect(detail(limited, 'CPU', 'Limit')).toBe('0.5 cores');
    expect(detail(limited, 'CPU', 'User time')).toBe('2.50 s');
    expect(detail(limited, 'CPU', 'System time')).toBe('0.00 s');

    const open = expand('open');
    expect(detail(open, 'CPU', 'Limit')).toBe('none set');
    expect(detail(open, 'Memory', 'Limit')).toBe('none set');

    const unread = expand('unread');
    expect(detail(unread, 'CPU', 'Limit')).toBe('n/a');
    expect(detail(unread, 'Memory', 'Limit')).toBe('n/a');
    expect(detail(unread, 'Network', 'Received')).toBe('n/a');
  });

  const load = (
    service_name: string,
    cpu_usage_cores: number,
    memory_working_set_bytes: number
  ) => ({
    ...unmeasured,
    name: `app-${service_name}-1`,
    service_name,
    cpu_usage_cores,
    memory_working_set_bytes,
  });
  const shown = () =>
    screen
      .getAllByRole('button', { name: /^Details of/ })
      .map((button) => button.getAttribute('aria-label')?.replace('Details of ', ''));

  it('shows a small load instead of rounding it to nothing', () => {
    render(
      <StackStats isLoading={false} onSelect={vi.fn()} stats={stats([load('web', 0.002, 1024)])} />
    );
    expect(screen.getAllByText('0.2%')).not.toHaveLength(0);
    expect(screen.queryByText(/0\.00 cores/)).toBeNull();
  });

  it.each([
    [0, '0.0%'],
    [0.0001, '<0.1%'],
    [0.5, '50%'],
  ])('shows %s cores as %s', (cores, expected) => {
    render(
      <StackStats isLoading={false} onSelect={vi.fn()} stats={stats([load('web', cores, 1)])} />
    );
    expect(screen.getAllByText(expected)).not.toHaveLength(0);
  });

  it('puts the heaviest first and keeps the order while the values change', () => {
    const props = { isLoading: false, onSelect: vi.fn() };
    const { rerender } = render(
      <StackStats {...props} stats={stats([load('a', 0.5, 1000), load('b', 0.1, 9000)])} />
    );
    expect(shown()).toEqual(['b', 'a']);
    rerender(
      <StackStats {...props} stats={stats([load('a', 0.5, 99000), load('b', 0.1, 9000)])} />
    );
    expect(shown()).toEqual(['b', 'a']);
    fireEvent.click(screen.getByRole('button', { name: 'CPU' }));
    expect(shown()).toEqual(['a', 'b']);
    fireEvent.click(screen.getByRole('button', { name: 'Name' }));
    expect(shown()).toEqual(['a', 'b']);
  });

  it('leads to the service', () => {
    const onSelect = vi.fn();
    render(<StackStats isLoading={false} stats={stats([load('web', 1, 1)])} onSelect={onSelect} />);
    fireEvent.click(screen.getByRole('button', { name: 'web' }));
    expect(onSelect).toHaveBeenCalledWith('web');
  });

  it('keeps a measured zero apart from a missing OOM count', () => {
    const { unmount } = render(
      <StackStats
        isLoading={false}
        onSelect={vi.fn()}
        stats={stats([{ ...unmeasured, name: 'app-web-1', service_name: 'web' }])}
      />
    );
    expect(screen.getByText('not measured')).toBeTruthy();
    unmount();

    render(
      <StackStats
        isLoading={false}
        onSelect={vi.fn()}
        stats={stats([{ ...unmeasured, name: 'app-web-1', service_name: 'web', oom_kills: 0 }])}
      />
    );
    expect(screen.getByText('no container has been killed')).toBeTruthy();
  });
});
