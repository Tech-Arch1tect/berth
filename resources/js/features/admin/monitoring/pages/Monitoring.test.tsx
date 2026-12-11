import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import Monitoring from './Monitoring';

const listState = vi.hoisted(() => ({ enabled: true }));
const createMutate = vi.fn();
const revokeMutate = vi.fn();
const invalidateQueries = vi.fn();

vi.mock('@tanstack/react-query', () => ({
  useQueryClient: () => ({ invalidateQueries }),
}));
vi.mock('../../../../api/generated/monitoring/monitoring', () => ({
  getGetApiV1AdminMonitoringTokensQueryKey: () => ['monitoring-tokens'],
  useGetApiV1AdminMonitoringTokens: () => ({
    isLoading: false,
    data: {
      data: {
        enabled: listState.enabled,
        tokens: [
          {
            id: 4,
            name: 'uptime kuma',
            token_prefix: 'brthmon_AbCdEfGh',
            created_at: '2026-12-01T10:00:00Z',
            created_by: 'test',
            last_used_at: null,
          },
        ],
      },
    },
  }),
  usePostApiV1AdminMonitoringTokens: () => ({ mutate: createMutate, isPending: false }),
  useDeleteApiV1AdminMonitoringTokensId: () => ({ mutate: revokeMutate, isPending: false }),
}));

beforeEach(() => {
  listState.enabled = true;
  createMutate.mockReset();
  revokeMutate.mockReset();
  invalidateQueries.mockReset();
  window.matchMedia = vi.fn().mockReturnValue({
    matches: true,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  });
});
afterEach(cleanup);

describe('Monitoring', () => {
  it('explains the host setting and offers no token creation while disabled', () => {
    listState.enabled = false;
    render(<Monitoring />);
    expect(screen.getByText(/disabled by the server configuration/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Create Token' })).toBeNull();
  });

  it('shows a new token once in an example request and refreshes the list', () => {
    createMutate.mockImplementation((_vars, options) =>
      options.onSuccess({
        data: {
          value: 'brthmon_secretvalue',
          token: {
            id: 9,
            name: 'grafana',
            token_prefix: 'brthmon_secretva',
            created_at: '2026-12-11T10:00:00Z',
            created_by: 'test',
            last_used_at: null,
          },
        },
      })
    );
    render(<Monitoring />);
    expect(screen.queryByText(/disabled by the server configuration/)).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Create Token' }));
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'grafana' } });
    const submit = screen
      .getAllByRole('button', { name: 'Create Token' })
      .find((button) => button.getAttribute('type') === 'submit');
    fireEvent.click(submit!);

    expect(createMutate.mock.calls[0][0]).toEqual({ data: { name: 'grafana' } });
    expect(invalidateQueries).toHaveBeenCalledWith({ queryKey: ['monitoring-tokens'] });
    const request = screen.getByLabelText('Example request') as HTMLTextAreaElement;
    expect(request.value).toBe(
      `curl -H "Authorization: Bearer brthmon_secretvalue" ${window.location.origin}/api/v1/monitoring`
    );

    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(screen.queryByLabelText('Example request')).toBeNull();
    expect(document.body.textContent).not.toContain('brthmon_secretvalue');
  });

  it('revokes the chosen token after confirmation', () => {
    render(<Monitoring />);
    fireEvent.click(screen.getAllByRole('button', { name: 'Revoke uptime kuma' })[0]);
    fireEvent.click(screen.getByRole('button', { name: 'Revoke' }));
    expect(revokeMutate.mock.calls[0][0]).toEqual({ id: 4 });
  });
});
