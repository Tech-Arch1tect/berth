import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  TerminalCloseMessage,
  TerminalErrorMessage,
  TerminalInputMessage,
  TerminalOutputMessage,
  TerminalResizeMessage,
  TerminalStartMessage,
  TerminalSuccessMessage,
} from '../../../api/generated/models';
import { useWebSocket } from '../../../shared/hooks/useWebSocket';

interface UseTerminalOptions {
  serverid: number;
  stackname: string;
  serviceName: string;
  containerName?: string;
  onOutput: (data: Uint8Array) => void;
  onConnect: () => void;
  onDisconnect: (exitCode?: number) => void;
  onError: (error: string) => void;
}

type State = 'connecting' | 'starting' | 'connected' | 'ended' | 'error';
type Incoming =
  | (TerminalSuccessMessage & { type: 'success' })
  | (TerminalOutputMessage & { type: 'terminal_output' })
  | (TerminalCloseMessage & { type: 'terminal_close' })
  | (TerminalErrorMessage & { type: 'error' });

const bytesOf = (base64: string) =>
  Uint8Array.from(atob(base64), (character) => character.charCodeAt(0));

export function useTerminal({
  serverid,
  stackname,
  serviceName,
  containerName,
  onOutput,
  onConnect,
  onDisconnect,
  onError,
}: UseTerminalOptions) {
  const [state, setState] = useState<State>('connecting');
  const [error, setError] = useState<string>();
  const sessionId = useRef('');
  const finished = useRef(false);
  const errorReported = useRef(false);

  const handleMessage = (raw: unknown) => {
    const message = raw as Incoming;
    if (finished.current) return;
    switch (message.type) {
      case 'success':
        if (!message.session_id) return;
        sessionId.current = message.session_id;
        errorReported.current = false;
        setError(undefined);
        setState('connected');
        onConnect();
        return;
      case 'terminal_output':
        if (message.session_id === sessionId.current) onOutput(bytesOf(message.output));
        return;
      case 'terminal_close':
        if (message.session_id !== sessionId.current) return;
        sessionId.current = '';
        finished.current = true;
        setState('ended');
        onDisconnect(message.exit_code ?? undefined);
        return;
      case 'error': {
        const reason = message.error || 'Unknown terminal error';
        errorReported.current = true;
        if (!sessionId.current) {
          setError(reason);
          setState('error');
        }
        onError(reason);
      }
    }
  };

  const { sendMessage, connectionStatus } = useWebSocket({
    path: `/ws/api/servers/${serverid}/stacks/${encodeURIComponent(stackname)}/terminal`,
    onMessage: handleMessage,
    onConnect: () => setState('starting'),
    onDisconnect: () => {
      const unexpected = !finished.current && (!!sessionId.current || !errorReported.current);
      sessionId.current = '';
      finished.current = true;
      setState((current) => (current === 'error' ? current : 'ended'));
      if (unexpected) onDisconnect();
    },
    autoReconnect: false,
  });

  useEffect(() => {
    if (state !== 'starting') return;
    const timer = setTimeout(() => {
      const start: TerminalStartMessage = {
        type: 'terminal_start',
        service_name: serviceName,
        container_name: containerName,
        cols: 80,
        rows: 24,
      };
      sendMessage(start);
    }, 100);
    return () => clearTimeout(timer);
  }, [state, serviceName, containerName, sendMessage]);

  const sendInput = useCallback(
    (input: string) => {
      if (!sessionId.current) return;
      const message: TerminalInputMessage = {
        type: 'terminal_input',
        timestamp: new Date().toISOString(),
        session_id: sessionId.current,
        input: Array.from(new TextEncoder().encode(input)),
      };
      sendMessage(message);
    },
    [sendMessage]
  );

  const resizeTerminal = useCallback(
    (cols: number, rows: number) => {
      if (!sessionId.current) return;
      const message: TerminalResizeMessage = {
        type: 'terminal_resize',
        timestamp: new Date().toISOString(),
        session_id: sessionId.current,
        cols,
        rows,
      };
      sendMessage(message);
    },
    [sendMessage]
  );

  const closeTerminal = useCallback(() => {
    if (!sessionId.current) return;
    const message: TerminalCloseMessage = {
      type: 'terminal_close',
      timestamp: new Date().toISOString(),
      session_id: sessionId.current,
    };
    sendMessage(message);
  }, [sendMessage]);

  return {
    state: connectionStatus === 'error' && state !== 'ended' ? 'error' : state,
    error,
    sendInput,
    resizeTerminal,
    closeTerminal,
  };
}
