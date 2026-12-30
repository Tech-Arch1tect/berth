import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { isApiError } from '../../../api/client';
import {
  getApiV1OperationLogsByOperationIdOperationId,
  getApiV1RunningOperations,
} from '../../../api/generated/operation-logs/operation-logs';
import type { OperationLogInfo } from '../../../api/generated/models';
import { useAuth } from '../../../shared/auth/auth-context';
import { streamOperation, type OperationStream } from '../api/operationStream';
import type { StreamMessage } from '../types';

const POLL_INTERVAL = 5000;
const FORMER_STORAGE_KEY = 'berth_operations_state';

export interface NewOperation {
  id: string;
  serverId: number;
  stackName: string;
  command: string;
  startTime: string;
}

export interface TrackedOperation extends NewOperation {
  running: boolean;
  lines: StreamMessage[];
  succeeded: boolean | null;
  exitCode?: number | null;
  durationMs?: number | null;
  summary?: string;
}

export type OperationsDockState = 'expanded' | 'collapsed' | 'hidden';

interface OperationsContextType {
  operations: TrackedOperation[];
  trackOperation: (operation: NewOperation) => void;
  removeOperation: (id: string) => void;
  clearCompleted: () => void;
  dockState: OperationsDockState;
  setDockState: (state: OperationsDockState) => void;
}

const OperationsContext = createContext<OperationsContextType | undefined>(undefined);

const resultOf = (log: OperationLogInfo) =>
  log.is_incomplete
    ? { succeeded: null }
    : {
        succeeded: log.success ?? false,
        exitCode: log.exit_code,
        durationMs: log.duration_ms,
        summary: log.summary,
      };

export function OperationsProvider({ children }: { children: ReactNode }) {
  const { isAuthenticated } = useAuth();
  const [operations, setOperations] = useState<TrackedOperation[]>([]);
  const [dockState, setDockState] = useState<OperationsDockState>('collapsed');
  const streams = useRef(new Map<string, OperationStream>());
  const latest = useRef(operations);

  useEffect(() => {
    latest.current = operations;
  }, [operations]);

  const update = useCallback(
    (id: string, change: (operation: TrackedOperation) => Partial<TrackedOperation>) =>
      setOperations((prev) =>
        prev.map((operation) =>
          operation.id === id ? { ...operation, ...change(operation) } : operation
        )
      ),
    []
  );

  const finish = useCallback(
    async (id: string, frame?: StreamMessage) => {
      let result: Partial<TrackedOperation> = frame
        ? { succeeded: frame.success ?? false, exitCode: frame.exitCode }
        : { succeeded: null };
      try {
        const { data } = await getApiV1OperationLogsByOperationIdOperationId(id);
        const lines = data.messages
          .filter((message) => message.message_type !== 'complete')
          .map((message) => ({
            type: message.message_type,
            data: message.message_data,
            timestamp: message.timestamp,
          }));
        result = { ...resultOf(data.log), ...(frame ? {} : { lines }) };
      } catch (error) {
        if (!frame && !isApiError(error)) return;
      }
      streams.current.get(id)?.close();
      streams.current.delete(id);
      update(id, () => ({ ...result, running: false }));
    },
    [update]
  );

  const trackOperation = useCallback(
    (operation: NewOperation) => {
      const { id, serverId, stackName } = operation;
      const known = latest.current.find((other) => other.id === id);
      if (streams.current.has(id) || (known && !known.running)) return;

      const fresh = { ...operation, running: true, lines: [], succeeded: null };
      setOperations((prev) =>
        prev.some((other) => other.id === id)
          ? prev.map((other) => (other.id === id ? fresh : other))
          : [...prev, fresh].sort((a, b) => Date.parse(b.startTime) - Date.parse(a.startTime))
      );
      const stream: OperationStream = streamOperation(serverId, stackName, id, {
        onMessage: (message) => {
          if (message.type === 'complete') void finish(id, message);
          else update(id, ({ lines }) => ({ lines: [...lines, message] }));
        },
        onClose: () => {
          if (streams.current.get(id) === stream) streams.current.delete(id);
        },
      });
      streams.current.set(id, stream);
    },
    [finish, update]
  );

  const poll = useCallback(async () => {
    const running = latest.current.filter((operation) => operation.running);
    let listed: OperationLogInfo[];
    try {
      listed = (await getApiV1RunningOperations()).data?.operations ?? [];
    } catch {
      return;
    }
    listed
      .filter((log) => log.is_incomplete && log.command !== 'terminal')
      .forEach((log) =>
        trackOperation({
          id: log.operation_id,
          serverId: log.server_id,
          stackName: log.stack_name,
          command: log.command,
          startTime: log.start_time ?? log.created_at,
        })
      );
    running
      .filter(({ id }) => !listed.some((log) => log.operation_id === id))
      .forEach(({ id }) => void finish(id));
  }, [finish, trackOperation]);

  useEffect(() => localStorage.removeItem(FORMER_STORAGE_KEY), []);

  useEffect(() => {
    if (!isAuthenticated) return;
    const openStreams = streams.current;
    void poll();
    const interval = setInterval(poll, POLL_INTERVAL);
    return () => {
      clearInterval(interval);
      openStreams.forEach((stream) => stream.close());
      openStreams.clear();
      setOperations([]);
    };
  }, [isAuthenticated, poll]);

  const value = useMemo(
    () => ({
      operations,
      trackOperation,
      removeOperation: (id: string) =>
        setOperations((prev) => prev.filter((operation) => operation.id !== id)),
      clearCompleted: () => setOperations((prev) => prev.filter((operation) => operation.running)),
      dockState,
      setDockState,
    }),
    [operations, trackOperation, dockState]
  );

  return <OperationsContext.Provider value={value}>{children}</OperationsContext.Provider>;
}

export const useOperationsContext = () => {
  const context = useContext(OperationsContext);
  if (!context) {
    throw new Error('useOperationsContext must be used within OperationsProvider');
  }
  return context;
};
