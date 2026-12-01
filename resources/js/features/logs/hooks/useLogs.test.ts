import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, renderHook } from '@testing-library/react';

import { useLogs } from './useLogs';
import { ApiError } from '../../../api/client';
import { getApiV1ServersServeridStacksStacknameLogs } from '../../../api/generated/logs/logs';

vi.mock('../../../api/generated/logs/logs', () => ({
  getApiV1ServersServeridStacksStacknameLogs: vi.fn(),
  getApiV1ServersServeridStacksStacknameContainersContainerNameLogs: vi.fn(),
}));

const stackLogs = vi.mocked(getApiV1ServersServeridStacksStacknameLogs);

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

describe('useLogs', () => {
  it('shows why the server refused the logs request', async () => {
    const reason =
      "stack 'demo': more than one compose file found, keep only one: compose.yaml, docker-compose.yml";
    stackLogs.mockRejectedValue(new ApiError(422, { error: { message: reason } }));

    const { result } = renderHook(() => useLogs({ serverid: 1, stackname: 'demo' }));
    await act(() => result.current.fetchLogs({ options: { tail: 100 } }));

    expect(result.current.error).toBe(reason);
  });
});
