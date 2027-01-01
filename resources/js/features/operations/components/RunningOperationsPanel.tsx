import React from 'react';
import { ArrowPathIcon, Cog6ToothIcon } from '@heroicons/react/24/outline';
import { useOperationsContext } from '../contexts/OperationsContext';
import { OperationList } from './OperationTracker';

export const RunningOperationsPanel: React.FC = () => {
  const { operations, clearCompleted, dockState, setDockState } = useOperationsContext();
  const runningOps = operations.filter((op) => op.running);
  const completedOps = operations.filter((op) => !op.running);

  if (operations.length === 0) {
    return null;
  }

  return (
    <div className="border-b border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900">
      <div className="flex flex-wrap items-center gap-2 border-b px-4 py-2 border-zinc-200 dark:border-zinc-800 surface-muted">
        {runningOps.length > 0 ? (
          <ArrowPathIcon className="h-4 w-4 animate-spin text-info" />
        ) : (
          <Cog6ToothIcon className="h-4 w-4 text-subtle" />
        )}
        <h3 className="min-w-0 flex-1 text-sm font-semibold text-strong">
          Live operations
          <span className="ml-2 font-normal text-muted">
            {runningOps.length} running · {completedOps.length} completed this session
          </span>
        </h3>
        {dockState === 'hidden' && (
          <button
            type="button"
            onClick={() => setDockState('expanded')}
            className="whitespace-nowrap rounded-lg px-2 py-1.5 text-xs font-medium text-teal-600 hover:bg-teal-50 dark:text-teal-400 dark:hover:bg-teal-900/20"
          >
            Show dock
          </button>
        )}
        {completedOps.length > 0 && (
          <button
            type="button"
            onClick={clearCompleted}
            className="whitespace-nowrap rounded-lg px-2 py-1.5 text-xs font-medium text-muted hover:bg-zinc-100 dark:hover:bg-zinc-800"
          >
            Clear completed
          </button>
        )}
      </div>
      <div className="max-h-72 overflow-y-auto">
        <OperationList />
      </div>
    </div>
  );
};
