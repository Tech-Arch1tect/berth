import { useCallback, useEffect, useRef, useState } from 'react';
import { Terminal as XTerm } from '@xterm/xterm';
import { FitAddon } from '@xterm/addon-fit';
import { WebLinksAddon } from '@xterm/addon-web-links';
import '@xterm/xterm/css/xterm.css';
import { useDarkMode } from '../../../shared/hooks/useDarkMode';
import { theme } from '../../../shared/theme';
import { cn } from '../../../shared/utils/cn';
import { showToast } from '../../../shared/utils/toast';
import { useTerminal } from '../hooks/useTerminal';
import { applyStickyCtrl } from '../utils/keySequences';
import { TerminalKeyBar } from './TerminalKeyBar';

interface TerminalProps {
  serverid: number;
  stackname: string;
  serviceName: string;
  containerName?: string;
  active: boolean;
}

const COLOURS = {
  dark: {
    background: '#18181b',
    foreground: '#fafafa',
    cursor: '#fafafa',
    selectionBackground: '#52525b',
  },
  light: {
    background: '#ffffff',
    foreground: '#18181b',
    cursor: '#18181b',
    selectionBackground: '#d4d4d8',
  },
};

const STATUS = {
  connecting: { text: 'Connecting...', dot: 'bg-amber-500', colour: theme.text.warning },
  starting: { text: 'Starting session...', dot: 'bg-amber-500', colour: theme.text.warning },
  connected: { text: 'Connected', dot: 'bg-emerald-500', colour: theme.text.success },
  ended: { text: 'Session ended', dot: 'bg-zinc-400', colour: theme.text.muted },
  error: { text: 'Connection error', dot: 'bg-red-500', colour: theme.text.danger },
};

const green = (text: string) => `\x1b[32m✓ ${text}\x1b[0m`;
const red = (text: string) => `\x1b[31m✗ ${text}\x1b[0m`;

export function Terminal({
  serverid,
  stackname,
  serviceName,
  containerName,
  active,
}: TerminalProps) {
  const { isDark } = useDarkMode();
  const colours = isDark ? COLOURS.dark : COLOURS.light;
  const containerRef = useRef<HTMLDivElement>(null);
  const xtermRef = useRef<XTerm | null>(null);
  const fitRef = useRef<FitAddon | null>(null);
  const [ctrlArmed, setCtrlArmed] = useState(false);
  const ctrlArmedRef = useRef(false);
  const errorShownRef = useRef(false);

  const armCtrl = useCallback((armed: boolean) => {
    ctrlArmedRef.current = armed;
    setCtrlArmed(armed);
  }, []);

  const { state, error, sendInput, resizeTerminal, closeTerminal } = useTerminal({
    serverid,
    stackname,
    serviceName,
    containerName,
    onOutput: (bytes) => xtermRef.current?.write(bytes),
    onConnect: () => {
      errorShownRef.current = false;
      xtermRef.current?.clear();
      xtermRef.current?.writeln(
        green(`Connected to ${[serviceName, containerName].filter(Boolean).join(':')}`)
      );
      setTimeout(fitToContainer, 100);
    },
    onDisconnect: (exitCode) => {
      const message =
        exitCode === undefined
          ? 'Terminal session disconnected'
          : `Terminal session ended (exit code: ${exitCode})`;
      if (exitCode === undefined ? !errorShownRef.current : exitCode !== 0) {
        showToast.error(message);
      }
      xtermRef.current?.writeln(exitCode === 0 ? green(message) : red(message));
    },
    onError: (message) => {
      errorShownRef.current = true;
      showToast.error(`Terminal error: ${message}`);
      xtermRef.current?.writeln(red(`Error: ${message}`));
    },
  });

  const fitToContainer = useCallback(() => {
    if (!containerRef.current?.offsetParent) return;
    try {
      fitRef.current?.fit();
      const size = fitRef.current?.proposeDimensions();
      if (size) resizeTerminal(size.cols, size.rows);
    } catch {
      return;
    }
  }, [resizeTerminal]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container?.offsetParent) return;

    const terminal = new XTerm({
      cursorBlink: true,
      fontFamily: 'Menlo, Monaco, "Courier New", monospace',
      fontSize: 14,
      lineHeight: 1.2,
      scrollback: 1000,
    });
    const fit = new FitAddon();
    terminal.loadAddon(fit);
    terminal.loadAddon(new WebLinksAddon());
    terminal.open(container);
    terminal.onData((data) => {
      const { output, consumed } = applyStickyCtrl(data, ctrlArmedRef.current);
      if (consumed) armCtrl(false);
      sendInput(output);
    });
    terminal.onResize(({ cols, rows }) => resizeTerminal(cols, rows));
    xtermRef.current = terminal;
    fitRef.current = fit;

    const observer = new ResizeObserver(() => setTimeout(fitToContainer, 50));
    observer.observe(container);

    return () => {
      observer.disconnect();
      terminal.dispose();
      xtermRef.current = null;
      fitRef.current = null;
    };
  }, [armCtrl, fitToContainer, resizeTerminal, sendInput]);

  useEffect(() => {
    if (xtermRef.current) xtermRef.current.options.theme = colours;
  }, [colours]);

  useEffect(() => {
    if (active) xtermRef.current?.focus();
  }, [active]);

  useEffect(() => closeTerminal, [closeTerminal]);

  const { text, dot, colour } = STATUS[state];

  return (
    <div className="flex h-full flex-col overflow-hidden bg-white dark:bg-zinc-900">
      <div className="flex items-center justify-between gap-4 border-b border-zinc-200 bg-zinc-50 px-4 py-2 dark:border-zinc-700 dark:bg-zinc-800">
        <span className={cn('flex items-center gap-2 text-sm font-medium', theme.text.standard)}>
          <span className={cn('h-2 w-2 shrink-0 rounded-full', dot)} />
          <span>
            {serviceName}
            {containerName && <span className={theme.text.muted}>:{containerName}</span>}
          </span>
        </span>
        <span className={cn('text-xs', colour)}>{error ?? text}</span>
      </div>

      <div className="flex-1 overflow-hidden">
        <div ref={containerRef} className="h-full w-full" />
      </div>

      <TerminalKeyBar
        onSend={sendInput}
        ctrlArmed={ctrlArmed}
        onToggleCtrl={() => armCtrl(!ctrlArmed)}
      />
    </div>
  );
}
