import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, renderHook } from '@testing-library/react';

import { useStackDetails } from './useStackDetails';
import { ApiError } from '../../../api/client';
import { useGetApiV1ServersServeridStacksStackname } from '../../../api/generated/stacks/stacks';

vi.mock('../../../api/generated/stacks/stacks', () => ({
  useGetApiV1ServersServeridStacksStackname: vi.fn(),
}));

const detailsQuery = vi.mocked(useGetApiV1ServersServeridStacksStackname);

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

function queryFailingWith(error: unknown) {
  return { data: undefined, error } as unknown as ReturnType<
    typeof useGetApiV1ServersServeridStacksStackname
  >;
}

describe('useStackDetails', () => {
  it('reports why the server could not read the stack', () => {
    const reason =
      "stack 'demo': more than one compose file found, keep only one: compose.yaml, docker-compose.yml";
    detailsQuery.mockReturnValue(
      queryFailingWith(new ApiError(422, { error: { message: reason } }))
    );

    const { result } = renderHook(() => useStackDetails({ serverid: 1, stackname: 'demo' }));

    expect(result.current.error?.message).toBe(reason);
  });

  it('falls back to a generic message when the failure carries none', () => {
    detailsQuery.mockReturnValue(queryFailingWith(new TypeError('Failed to fetch')));

    const { result } = renderHook(() => useStackDetails({ serverid: 1, stackname: 'demo' }));

    expect(result.current.error?.message).toBe('Unable to connect to the Docker stack.');
  });
});
