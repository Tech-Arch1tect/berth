import { useEffect, useRef, useState } from 'react';
import { postApiV1ServersServeridStacksStacknameOperations } from '../../../api/generated/operations/operations';
import { showToast } from '../../../shared/utils/toast';
import { useOperationsContext } from '../contexts/OperationsContext';
import type { OperationRequest } from '../types';
import { outcomeOf, type OperationOutcome } from '../utils/operationText';

interface UseOperationsOptions {
  serverid: number;
  stackname: string;
  onFinished?: (outcome: OperationOutcome) => void;
}

export function showOutcome({ succeeded, message }: OperationOutcome) {
  if (succeeded === null) showToast.info(message);
  else showToast[succeeded ? 'success' : 'error'](message);
}

export function useOperations({ serverid, stackname, onFinished }: UseOperationsOptions) {
  const { operations, trackOperation } = useOperationsContext();
  const [activeId, setActiveId] = useState<string | null>(null);
  const active = operations.find((operation) => operation.id === activeId);

  const reportedId = useRef<string | null>(null);
  const onFinishedRef = useRef(onFinished);
  useEffect(() => {
    onFinishedRef.current = onFinished;
  });

  useEffect(() => {
    if (!active || active.running || reportedId.current === active.id) return;
    reportedId.current = active.id;
    onFinishedRef.current?.(outcomeOf(active));
  }, [active]);

  return {
    runningCommand: active?.running ? active.command : undefined,
    startOperation: async (operation: OperationRequest) => {
      const { data } = await postApiV1ServersServeridStacksStacknameOperations(
        serverid,
        stackname,
        operation
      );
      trackOperation({
        id: data.operationId,
        serverId: serverid,
        stackName: stackname,
        command: operation.command,
        startTime: new Date().toISOString(),
      });
      setActiveId(data.operationId);
    },
  };
}
