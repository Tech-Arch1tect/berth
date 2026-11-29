import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import { act, cleanup, render } from '@testing-library/react';

import { Terminal } from './Terminal';

const xterm = vi.hoisted(() => ({
  instances: [] as Array<{
    open: Mock;
    dispose: Mock;
    data?: (input: string) => void;
  }>,
  fit: vi.fn(),
}));

vi.mock('@xterm/xterm', () => ({
  Terminal: class {
    options = {};
    open = vi.fn();
    dispose = vi.fn();
    write = vi.fn();
    writeln = vi.fn();
    clear = vi.fn();
    loadAddon = vi.fn();
    data?: (input: string) => void;
    constructor() {
      xterm.instances.push(this);
    }
    onData(listener: (input: string) => void) {
      this.data = listener;
    }
    onResize() {}
  },
}));
vi.mock('@xterm/addon-fit', () => ({
  FitAddon: class {
    fit = xterm.fit;
    proposeDimensions = () => ({ cols: 120, rows: 40 });
  },
}));
vi.mock('@xterm/addon-web-links', () => ({ WebLinksAddon: class {} }));
vi.mock('../../../shared/hooks/useDarkMode', () => ({ useDarkMode: () => ({ isDark: false }) }));

const session = vi.hoisted(() => ({
  sendInput: vi.fn(() => true),
  resizeTerminal: vi.fn(() => true),
  closeTerminal: vi.fn(),
}));
vi.mock('../hooks/useTerminal', () => ({
  useTerminal: () => ({
    session: { isConnected: true, isConnecting: false },
    connectionStatus: 'connected',
    ...session,
  }),
}));

const observers: Array<{ callback: () => void; observe: Mock; disconnect: Mock }> = [];
let containerVisible = true;

beforeEach(() => {
  vi.useFakeTimers();
  xterm.instances.length = 0;
  observers.length = 0;
  containerVisible = true;
  window.ResizeObserver = class {
    observe = vi.fn();
    disconnect = vi.fn();
    unobserve = vi.fn();
    constructor(public callback: () => void) {
      observers.push(this);
    }
  } as unknown as typeof ResizeObserver;
  Object.defineProperty(HTMLElement.prototype, 'offsetParent', {
    configurable: true,
    get: () => (containerVisible ? document.body : null),
  });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.clearAllMocks();
});

const terminal = <Terminal serverid={1} stackname="app" serviceName="web" />;

describe('Terminal', () => {
  it('refits and sends the new size when its container resizes', () => {
    render(terminal);
    expect(xterm.instances).toHaveLength(1);
    expect(observers).toHaveLength(1);
    act(() => vi.advanceTimersByTime(200));
    xterm.fit.mockClear();
    session.resizeTerminal.mockClear();
    act(() => observers[0].callback());
    act(() => vi.advanceTimersByTime(50));
    expect(xterm.fit).toHaveBeenCalled();
    expect(session.resizeTerminal).toHaveBeenCalledWith(120, 40);
  });

  it('sends typed input to the session', () => {
    render(terminal);
    act(() => xterm.instances[0].data?.('ls\r'));
    expect(session.sendInput).toHaveBeenCalledWith('ls\r');
  });

  it('stops observing and disposes the terminal when unmounted', () => {
    const { unmount } = render(terminal);
    const observer = observers[0];
    unmount();
    expect(observer.disconnect).toHaveBeenCalled();
    expect(xterm.instances[0].dispose).toHaveBeenCalled();
    expect(session.closeTerminal).toHaveBeenCalled();
  });

  it('does not build a terminal inside a hidden container', () => {
    containerVisible = false;
    render(terminal);
    expect(xterm.instances).toHaveLength(0);
    expect(observers).toHaveLength(0);
  });

  it('keeps the session size while its tab is hidden', () => {
    render(terminal);
    act(() => vi.advanceTimersByTime(200));
    xterm.fit.mockClear();
    session.resizeTerminal.mockClear();
    containerVisible = false;
    act(() => observers[0].callback());
    act(() => vi.advanceTimersByTime(50));
    expect(xterm.fit).not.toHaveBeenCalled();
    expect(session.resizeTerminal).not.toHaveBeenCalled();

    containerVisible = true;
    act(() => observers[0].callback());
    act(() => vi.advanceTimersByTime(50));
    expect(session.resizeTerminal).toHaveBeenCalledWith(120, 40);
  });
});
