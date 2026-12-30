import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { Toaster } from 'react-hot-toast';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { TerminalPanel } from './components/TerminalPanel';
import { TerminalPanelProvider, useTerminalPanel } from './contexts/TerminalPanelContext';

const xterm = vi.hoisted(() => ({
  focused: [] as number[],
  written: [] as (string | Uint8Array)[],
  count: 0,
}));
vi.mock('@xterm/xterm', () => ({
  Terminal: class {
    options = {};
    id = ++xterm.count;
    open() {}
    dispose() {}
    clear() {}
    loadAddon() {}
    onData() {}
    onResize() {}
    writeln() {}
    write(data: string | Uint8Array) {
      xterm.written.push(data);
    }
    focus() {
      xterm.focused.push(this.id);
    }
  },
}));
vi.mock('@xterm/addon-fit', () => ({
  FitAddon: class {
    fit() {}
    proposeDimensions = () => ({ cols: 120, rows: 40 });
  },
}));
vi.mock('@xterm/addon-web-links', () => ({ WebLinksAddon: class {} }));
vi.mock('../../shared/auth/auth-context', () => ({ getAccessToken: () => 'token' }));

class Socket {
  static OPEN = 1;
  static all: Socket[] = [];
  readyState = 1;
  sent: { type: string }[] = [];
  onopen?: () => void;
  onclose?: () => void;
  onmessage?: (event: { data: string }) => void;
  constructor() {
    Socket.all.push(this);
  }
  send(message: string) {
    this.sent.push(JSON.parse(message));
  }
  close() {}
  receive(message: object) {
    act(() => this.onmessage?.({ data: JSON.stringify(message) }));
  }
}

function OpenButton() {
  const { openTerminal, state } = useTerminalPanel();
  return (
    <button
      onClick={() =>
        openTerminal({ serverid: 1, stackname: 'app', serviceName: 'web', containerName: 'web-1' })
      }
    >
      {`Open, height ${state.height}`}
    </button>
  );
}
const focused = () => xterm.focused[xterm.focused.length - 1];
const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
const openOne = () => fireEvent.click(screen.getByRole('button', { name: /^Open, height/ }));
const start = async () => {
  openOne();
  const socket = Socket.all[Socket.all.length - 1];
  act(() => socket.onopen?.());
  await pass(150);
  socket.receive({ type: 'success', session_id: 'abcdefgh-1' });
  await pass(150);
  return socket;
};

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  localStorage.clear();
  xterm.focused.length = 0;
  xterm.written.length = 0;
  xterm.count = 0;
  Socket.all.length = 0;
  vi.stubGlobal('WebSocket', Socket);
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
    }
  );
  window.matchMedia = vi.fn().mockReturnValue({
    matches: true,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  });
  Object.defineProperty(HTMLElement.prototype, 'offsetParent', {
    configurable: true,
    get: () => document.body,
  });
  render(
    <TerminalPanelProvider>
      <OpenButton />
      <TerminalPanel />
      <Toaster />
    </TerminalPanelProvider>
  );
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('takes the keyboard when a terminal opens or its tab is chosen', async () => {
  await start();
  expect(focused()).toBe(1);
  await start();
  expect(focused()).toBe(2);
  fireEvent.click(screen.getByRole('button', { name: 'web:web-1' }));
  expect(focused()).toBe(1);
});

it('keeps a character whole when it arrives in two pieces', async () => {
  const socket = await start();
  const bytes = new TextEncoder().encode('5 €');
  for (const piece of [bytes.slice(0, 3), bytes.slice(3)]) {
    socket.receive({
      type: 'terminal_output',
      session_id: 'abcdefgh-1',
      output: btoa(String.fromCharCode(...piece)),
    });
  }
  const decoder = new TextDecoder();
  const shown = xterm.written
    .map((data) => (typeof data === 'string' ? data : decoder.decode(data, { stream: true })))
    .join('');
  expect(shown).toBe('5 €');
});

it('shows the connection by a coloured dot and without a message on top', async () => {
  await start();
  const status = screen.getByText('Connected');
  expect(status).toBeTruthy();
  expect(document.querySelector('.rounded-full.bg-emerald-500')).toBeTruthy();
  expect(screen.queryByText(/session started/i)).toBeNull();
});

it('says why an eleventh terminal does not open', async () => {
  for (let i = 0; i < 10; i++) openOne();
  expect(screen.queryByText(/10 terminals are open/)).toBeNull();
  openOne();
  await pass(50);
  expect(screen.getByText(/10 terminals are open/)).toBeTruthy();
  expect(screen.getByText('Terminals (10)')).toBeTruthy();
});

it('changes the height with the keyboard', () => {
  openOne();
  fireEvent.keyDown(screen.getByRole('separator', { name: 'Resize the terminals' }), {
    key: 'ArrowUp',
  });
  expect(screen.getByText('Open, height 416')).toBeTruthy();
});

it('tells when a session fails', async () => {
  const socket = await start();
  socket.receive({ type: 'terminal_close', session_id: 'abcdefgh-1', exit_code: 3 });
  await pass(50);
  expect(screen.getByText('Terminal session ended (exit code: 3)')).toBeTruthy();
  expect(screen.getByText('Session ended')).toBeTruthy();
});
