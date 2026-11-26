import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

import { useAgentDiscovery } from './useAgentDiscovery';
import { AgentUpdateService } from '../services/agentUpdateService';
import type { ServerInfo, Stack, StackDetails } from '../../../../api/generated/models';

vi.mock('../services/agentUpdateService', () => ({
  AgentUpdateService: { getServers: vi.fn(), getServerStacks: vi.fn(), getStackDetails: vi.fn() },
}));

const service = vi.mocked(AgentUpdateService);

function server(id: number, name: string, active = true): ServerInfo {
  return { id, name, host: `${name}.example`, is_active: active } as ServerInfo;
}

function wrapper({ children }: { children: ReactNode }) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

beforeEach(() => {
  service.getServers.mockResolvedValue([
    server(1, 'alpha'),
    server(2, 'beta'),
    server(3, 'gamma', false),
    server(4, 'delta'),
  ]);
  service.getServerStacks.mockImplementation(async (id: number) => {
    if (id === 4) throw new Error('agent offline');
    return (id === 1 ? [{ name: 'berth-agent' }, { name: 'web' }] : [{ name: 'web' }]) as Stack[];
  });
  service.getStackDetails.mockResolvedValue({
    services: [
      { name: 'agent', image: 'ghcr.io/berth/agent:1.4.0' },
      { name: 'socket-proxy', image: 'proxy:2' },
    ],
  } as StackDetails);
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('useAgentDiscovery', () => {
  it('reports each server and which ones run the agent stack', async () => {
    const { result } = renderHook(() => useAgentDiscovery(), { wrapper });
    expect(result.current.loading).toBe(true);
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.error).toBeNull();
    expect(result.current.servers).toEqual([
      {
        serverId: 1,
        serverName: 'alpha',
        serverHost: 'alpha.example',
        hasAgentStack: true,
        currentImages: { agent: 'ghcr.io/berth/agent:1.4.0', 'socket-proxy': 'proxy:2' },
      },
      {
        serverId: 2,
        serverName: 'beta',
        serverHost: 'beta.example',
        hasAgentStack: false,
        currentImages: undefined,
      },
      { serverId: 3, serverName: 'gamma', serverHost: 'gamma.example', hasAgentStack: false },
      { serverId: 4, serverName: 'delta', serverHost: 'delta.example', hasAgentStack: false },
    ]);
    expect(result.current.agentServers.map((s) => s.serverId)).toEqual([1]);
    expect(service.getServerStacks).not.toHaveBeenCalledWith(3);
  });

  it('keeps the agent server without images when its details cannot be read', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    service.getStackDetails.mockRejectedValue(new Error('details unavailable'));
    const { result } = renderHook(() => useAgentDiscovery(), { wrapper });
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.agentServers).toEqual([
      {
        serverId: 1,
        serverName: 'alpha',
        serverHost: 'alpha.example',
        hasAgentStack: true,
        currentImages: undefined,
      },
    ]);
  });

  it('reports a failure to list servers', async () => {
    service.getServers.mockRejectedValue(new Error('servers unavailable'));
    const { result } = renderHook(() => useAgentDiscovery(), { wrapper });
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.error).toBe('servers unavailable');
    expect(result.current.servers).toEqual([]);
  });

  it('shows loading while discovering again and then the new results', async () => {
    const { result } = renderHook(() => useAgentDiscovery(), { wrapper });
    await waitFor(() => expect(result.current.loading).toBe(false));
    let finish: (value: ServerInfo[]) => void = () => undefined;
    service.getServers.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    let rediscovery: Promise<void> = Promise.resolve();
    act(() => {
      rediscovery = result.current.discover();
    });
    await waitFor(() => expect(result.current.loading).toBe(true));
    await act(async () => {
      finish([server(2, 'beta')]);
      await rediscovery;
    });
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.servers.map((s) => s.serverName)).toEqual(['beta']);
  });

  it('does not discover on its own when automatic discovery is off', async () => {
    renderHook(() => useAgentDiscovery({ autoDiscover: false }), { wrapper });
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(service.getServers).not.toHaveBeenCalled();
  });
});
