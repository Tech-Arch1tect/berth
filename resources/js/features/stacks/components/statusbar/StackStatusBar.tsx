import React from 'react';
import type { ComposeService } from '../../../../api/generated/models';
import { WebSocketConnectionStatus } from '../../../../shared/websocket/connection';
import { cn } from '../../../../shared/utils/cn';
import { theme } from '../../../../shared/theme';
import { UpdatedAgo } from '../../../../shared/components/UpdatedAgo';
import { countReadyServices } from '../../utils/statusHelpers';

interface StackStatusBarProps {
  services: ComposeService[];
  connectionStatus: WebSocketConnectionStatus;
  updatedAt: number;
  isOperationRunning: boolean;
  runningOperation?: string;
}

export const StackStatusBar: React.FC<StackStatusBarProps> = ({
  services,
  connectionStatus,
  updatedAt,
  isOperationRunning,
  runningOperation,
}) => {
  const { ready: readyCount, required: totalCount } = countReadyServices(services);

  const connectionConfig: Record<WebSocketConnectionStatus, { dot: string; text: string }> = {
    connected: {
      dot: 'bg-emerald-500',
      text: 'Connected',
    },
    connecting: {
      dot: 'bg-amber-500 animate-pulse',
      text: 'Connecting...',
    },
    disconnected: {
      dot: 'bg-zinc-400',
      text: 'Disconnected',
    },
    error: {
      dot: 'bg-red-500',
      text: 'Error',
    },
  };

  const conn = connectionConfig[connectionStatus];

  return (
    <div
      className={cn(
        'h-6 px-3 flex items-center justify-between text-xs border-t',
        'border-zinc-200 dark:border-zinc-800',
        theme.surface.muted
      )}
    >
      {/* Left side */}
      <div className="flex items-center gap-4">
        {/* Connection status */}
        <div className="flex items-center gap-1.5">
          <span className={cn('w-2 h-2 rounded-full', conn.dot)} />
          <span className={theme.text.muted}>{conn.text}</span>
        </div>

        {/* Service counts */}
        <div className={theme.text.muted}>
          <span
            className={readyCount === totalCount ? 'text-emerald-600 dark:text-emerald-400' : ''}
          >
            {readyCount}
          </span>
          <span className={theme.text.subtle}>/</span>
          <span>{totalCount}</span>
          <span className={cn('ml-1', theme.text.subtle)}>services ready</span>
        </div>
      </div>

      {/* Right side */}
      <div className="flex items-center gap-4">
        {/* Operation status */}
        {isOperationRunning && runningOperation && (
          <div className="flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-teal-500 animate-pulse" />
            <span className="text-teal-600 dark:text-teal-400">{runningOperation}</span>
          </div>
        )}

        <UpdatedAgo at={updatedAt} />
      </div>
    </div>
  );
};
