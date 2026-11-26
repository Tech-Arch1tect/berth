import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import { act, cleanup, renderHook } from '@testing-library/react';

import { useWebSocket } from './useWebSocket';
import { openAuthenticatedWebSocket, type WebSocketHandlers } from '../websocket/connection';

vi.mock('../websocket/connection', () => ({ openAuthenticatedWebSocket: vi.fn() }));

interface FakeSocket {
  path: string;
  handlers: WebSocketHandlers;
  readyState: number;
  close: Mock;
  send: Mock;
}

let sockets: FakeSocket[] = [];
const latest = () => sockets[sockets.length - 1];

beforeEach(() => {
  vi.useFakeTimers();
  sockets = [];
  vi.mocked(openAuthenticatedWebSocket).mockImplementation((path, handlers) => {
    const socket: FakeSocket = {
      path,
      handlers,
      readyState: WebSocket.CONNECTING,
      close: vi.fn(),
      send: vi.fn(),
    };
    sockets.push(socket);
    return socket as unknown as WebSocket;
  });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.clearAllMocks();
});

const open = (socket: FakeSocket) =>
  act(() => {
    socket.readyState = WebSocket.OPEN;
    socket.handlers.onOpen?.();
  });
const close = (socket: FakeSocket) =>
  act(() => {
    socket.readyState = WebSocket.CLOSED;
    socket.handlers.onClose?.({} as CloseEvent);
  });

describe('useWebSocket', () => {
  it('connects on mount and reports the connection', () => {
    const onConnect = vi.fn();
    const { result } = renderHook(() => useWebSocket({ path: '/ws/a', onConnect }));
    expect(sockets).toHaveLength(1);
    expect(latest().path).toBe('/ws/a');
    expect(result.current.connectionStatus).toBe('connecting');
    expect(result.current.isConnected).toBe(false);
    open(latest());
    expect(result.current.connectionStatus).toBe('connected');
    expect(result.current.isConnected).toBe(true);
    expect(onConnect).toHaveBeenCalledTimes(1);
  });

  it('passes messages to the latest handler', () => {
    const first = vi.fn();
    const second = vi.fn();
    const { rerender } = renderHook(({ onMessage }) => useWebSocket({ path: '/ws/a', onMessage }), {
      initialProps: { onMessage: first },
    });
    open(latest());
    rerender({ onMessage: second });
    act(() => latest().handlers.onMessage?.({ type: 'update' }));
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledWith({ type: 'update' });
    expect(sockets).toHaveLength(1);
  });

  it('reconnects after the connection drops', () => {
    const onDisconnect = vi.fn();
    const { result } = renderHook(() =>
      useWebSocket({ path: '/ws/a', onDisconnect, reconnectInterval: 1000 })
    );
    open(latest());
    close(latest());
    expect(result.current.connectionStatus).toBe('disconnected');
    expect(result.current.isConnected).toBe(false);
    expect(onDisconnect).toHaveBeenCalledTimes(1);
    act(() => vi.advanceTimersByTime(999));
    expect(sockets).toHaveLength(1);
    act(() => vi.advanceTimersByTime(1));
    expect(sockets).toHaveLength(2);
    expect(result.current.connectionStatus).toBe('connecting');
    open(latest());
    expect(result.current.connectionStatus).toBe('connected');
  });

  it('stays disconnected when automatic reconnection is off', () => {
    const { result } = renderHook(() => useWebSocket({ path: '/ws/a', autoReconnect: false }));
    open(latest());
    close(latest());
    act(() => vi.advanceTimersByTime(60000));
    expect(sockets).toHaveLength(1);
    expect(result.current.connectionStatus).toBe('disconnected');
  });

  it('reports a socket error', () => {
    const { result } = renderHook(() => useWebSocket({ path: '/ws/a' }));
    act(() => latest().handlers.onError?.());
    expect(result.current.connectionStatus).toBe('error');
  });

  it('reports an error when the socket cannot be created', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.mocked(openAuthenticatedWebSocket).mockImplementationOnce(() => {
      throw new SyntaxError('invalid url');
    });
    const { result } = renderHook(() => useWebSocket({ path: '/ws/a' }));
    await act(async () => undefined);
    expect(result.current.connectionStatus).toBe('error');
  });

  it('moves to the new path when the path changes', () => {
    const { result, rerender } = renderHook(({ path }) => useWebSocket({ path }), {
      initialProps: { path: '/ws/a' },
    });
    const first = latest();
    open(first);
    expect(result.current.connectionStatus).toBe('connected');
    rerender({ path: '/ws/b' });
    expect(first.close).toHaveBeenCalled();
    expect(sockets).toHaveLength(2);
    expect(latest().path).toBe('/ws/b');
    expect(result.current.connectionStatus).toBe('connecting');
    open(latest());
    expect(result.current.connectionStatus).toBe('connected');
  });

  it('closes the socket and cancels a pending reconnect when unmounted', () => {
    const { unmount } = renderHook(() => useWebSocket({ path: '/ws/a', reconnectInterval: 1000 }));
    open(latest());
    close(latest());
    unmount();
    act(() => vi.advanceTimersByTime(5000));
    expect(sockets).toHaveLength(1);
  });

  it('closes an open socket when unmounted', () => {
    const { unmount } = renderHook(() => useWebSocket({ path: '/ws/a' }));
    open(latest());
    unmount();
    expect(latest().close).toHaveBeenCalled();
  });

  it('reconnects on request only when not already open', () => {
    const { result } = renderHook(() => useWebSocket({ path: '/ws/a', autoReconnect: false }));
    open(latest());
    act(() => result.current.reconnect());
    expect(sockets).toHaveLength(1);
    close(latest());
    act(() => result.current.reconnect());
    expect(sockets).toHaveLength(2);
    expect(result.current.connectionStatus).toBe('connecting');
  });

  it('sends only while connected', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const { result } = renderHook(() => useWebSocket({ path: '/ws/a' }));
    expect(result.current.sendMessage({ type: 'ping' })).toBe(false);
    open(latest());
    expect(result.current.sendMessage({ type: 'ping' })).toBe(true);
    expect(latest().send).toHaveBeenCalledWith('{"type":"ping"}');
  });
});
