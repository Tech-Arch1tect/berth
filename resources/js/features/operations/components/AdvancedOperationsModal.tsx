import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { Banner } from '../../../shared/components/Banner';
import { Button } from '../../../shared/components/Button';
import { Modal } from '../../../shared/components/Modal';
import { useServerStack } from '../../../shared/contexts/ServerStackContext';
import { messageFromApiError } from '../../../shared/utils/api-errors';
import { cn } from '../../../shared/utils/cn';
import { theme } from '../../../shared/theme';
import { useOperationsContext } from '../contexts/OperationsContext';
import { useOperations } from '../hooks/useOperations';
import {
  draftHasInvalidValue,
  emptyOperationDraft,
  operationFromDraft,
} from '../utils/operationOptions';
import { OperationBuilder } from './OperationBuilder';
import { OperationList } from './OperationTracker';

interface AdvancedOperationsModalProps {
  services: string[];
  onClose: () => void;
}

export function AdvancedOperationsModal({ services, onClose }: AdvancedOperationsModalProps) {
  const { serverId, stackName, serverName } = useServerStack();
  const { operations } = useOperationsContext();
  const { runningCommand, startOperation } = useOperations({
    serverid: serverId,
    stackname: stackName,
  });
  const [draft, setDraft] = useState(emptyOperationDraft);
  const start = useMutation({ mutationFn: () => startOperation(operationFromDraft(draft)) });
  const runningCount = operations.filter((operation) => operation.running).length;
  const heading = cn('text-sm font-semibold', theme.text.strong);
  const half = 'min-h-0 flex-1 overflow-y-auto lg:w-1/2 lg:flex-none';

  return (
    <Modal
      isOpen
      onClose={onClose}
      title="Advanced Operations"
      subtitle={`${stackName} on ${serverName ?? `server ${serverId}`}`}
      size="2xl"
    >
      <div className="-mx-6 -my-4 flex h-[75vh] flex-col overflow-hidden lg:flex-row">
        <div
          className={cn(
            half,
            'space-y-4 border-b border-zinc-200 p-4 dark:border-zinc-700 lg:border-b-0 lg:border-r'
          )}
        >
          <h4 className={heading}>Build Custom Operation</h4>
          <OperationBuilder
            value={draft}
            onChange={setDraft}
            services={services.map((name) => ({ name, service_name: name }))}
            disabled={!!runningCommand}
          />
          {start.error && (
            <Banner tone="danger">
              {messageFromApiError(start.error, 'The operation could not be started')}
            </Banner>
          )}
          <div className="flex justify-end">
            <Button
              tone="primary"
              onClick={() => start.mutate()}
              disabled={!!runningCommand || draftHasInvalidValue(draft)}
              pending={start.isPending}
              pendingLabel="Starting..."
            >
              Run Operation
            </Button>
          </div>
        </div>

        <div className={half}>
          <h4 className={cn('border-b border-zinc-200 p-4 dark:border-zinc-700', heading)}>
            Operations ({runningCount} running, {operations.length - runningCount} completed)
          </h4>
          {operations.length === 0 && (
            <p className={cn('p-8 text-center text-sm', theme.text.muted)}>No operations running</p>
          )}
          <OperationList />
        </div>
      </div>
    </Modal>
  );
}
