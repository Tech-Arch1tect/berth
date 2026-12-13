import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import Notifications from './Notifications';

const createMutate = vi.fn();
const updateMutate = vi.fn();
const deleteMutate = vi.fn();
const testMutate = vi.fn();
const invalidateQueries = vi.fn();

vi.mock('@tanstack/react-query', () => ({
  useQueryClient: () => ({ invalidateQueries }),
}));
vi.mock('../../../../api/generated/notifications/notifications', () => ({
  getGetApiV1AdminNotificationDestinationsQueryKey: () => ['admin-destinations'],
  getGetApiV1NotificationDestinationsQueryKey: () => ['destination-options'],
  useGetApiV1AdminNotificationDestinations: () => ({
    isLoading: false,
    data: {
      data: [
        {
          id: 3,
          name: 'ops hook',
          kind: 'webhook',
          email_addresses: [],
          created_at: '2026-12-01T10:00:00Z',
          updated_at: '2026-12-01T10:00:00Z',
        },
        {
          id: 4,
          name: 'ops mail',
          kind: 'email',
          email_addresses: ['ops@example.com', 'oncall@example.com'],
          created_at: '2026-12-01T10:00:00Z',
          updated_at: '2026-12-01T10:00:00Z',
        },
      ],
    },
  }),
  usePostApiV1AdminNotificationDestinations: () => ({ mutate: createMutate, isPending: false }),
  usePutApiV1AdminNotificationDestinationsId: () => ({ mutate: updateMutate, isPending: false }),
  useDeleteApiV1AdminNotificationDestinationsId: () => ({ mutate: deleteMutate, isPending: false }),
  usePostApiV1AdminNotificationDestinationsIdTest: () => ({ mutate: testMutate, isPending: false }),
}));
vi.mock('../../../../api/generated/schedules/schedules', () => ({
  getGetApiV1SchedulesQueryKey: () => ['schedules'],
  useGetApiV1Schedules: () => ({
    data: {
      data: [
        { id: 1, name: 'patch core', destinations: [{ id: 3, name: 'ops hook', kind: 'webhook' }] },
        { id: 2, name: 'patch edge', destinations: [{ id: 3, name: 'ops hook', kind: 'webhook' }] },
        { id: 5, name: 'nightly dump', destinations: [] },
      ],
    },
  }),
}));

beforeEach(() => {
  for (const mock of [createMutate, updateMutate, deleteMutate, testMutate, invalidateQueries]) {
    mock.mockReset();
  }
  window.matchMedia = vi.fn().mockReturnValue({
    matches: true,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  });
});
afterEach(cleanup);

describe('Notifications', () => {
  it('never shows a webhook URL and lists email addresses', () => {
    render(<Notifications />);
    expect(screen.getByText('Webhook (URL hidden)')).toBeTruthy();
    expect(screen.getByText('ops@example.com, oncall@example.com')).toBeTruthy();
  });

  it('creates a webhook destination and refreshes the lists job editors read', () => {
    createMutate.mockImplementation((_vars, options) => options.onSuccess());
    render(<Notifications />);

    fireEvent.click(screen.getByRole('button', { name: 'Create Destination' }));
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: ' ntfy relay ' } });
    fireEvent.click(screen.getByLabelText('Webhook'));
    fireEvent.change(screen.getByLabelText('Webhook URL'), {
      target: { value: 'https://relay.example/hook' },
    });
    const buttons = screen.getAllByRole('button', { name: 'Create Destination' });
    fireEvent.click(buttons[buttons.length - 1]);

    expect(createMutate).toHaveBeenCalledWith(
      {
        data: {
          name: 'ntfy relay',
          kind: 'webhook',
          email_addresses: [],
          webhook_url: 'https://relay.example/hook',
        },
      },
      expect.anything()
    );
    const keys = invalidateQueries.mock.calls.map(([arg]) => arg.queryKey[0]);
    expect(keys).toEqual(
      expect.arrayContaining(['admin-destinations', 'destination-options', 'schedules'])
    );
  });

  it('keeps the stored webhook URL when an edit leaves it blank', () => {
    render(<Notifications />);
    fireEvent.click(screen.getByRole('button', { name: 'Edit ops hook' }));
    expect(screen.queryByLabelText('Email')).toBeNull();
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'ops alerts' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    expect(updateMutate).toHaveBeenCalledWith(
      {
        id: 3,
        data: { name: 'ops alerts', kind: 'webhook', email_addresses: [], webhook_url: '' },
      },
      expect.anything()
    );
  });

  it('names the jobs a deletion removes the destination from', () => {
    render(<Notifications />);
    fireEvent.click(screen.getByRole('button', { name: 'Delete ops hook' }));
    expect(screen.getByText(/stop notifying it: patch core, patch edge\./)).toBeTruthy();
  });

  it('reports why a test notification was not sent', () => {
    testMutate.mockImplementation((_vars, options) => {
      options.onSuccess({
        data: { state: 'failed', reason: 'the webhook answered with status 500' },
      });
      options.onSettled();
    });
    render(<Notifications />);
    fireEvent.click(screen.getByRole('button', { name: 'Send a test notification to ops hook' }));

    expect(testMutate).toHaveBeenCalledWith({ id: 3 }, expect.anything());
    expect(screen.getByRole('status').textContent).toBe(
      'The test notification to ops hook was not sent: the webhook answered with status 500.'
    );
  });
});
