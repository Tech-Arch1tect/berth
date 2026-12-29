import React from 'react';
import { cn } from '../utils/cn';
import { ServerStatus, SERVER_STATUS_DOT, SERVER_STATUS_PULSE } from '../utils/serverStatus';

interface ServerStatusDotProps {
  status: ServerStatus;
  className?: string;
}

export const ServerStatusDot: React.FC<ServerStatusDotProps> = ({ status, className }) => (
  <span
    className={cn(
      'w-2 h-2 rounded-full flex-shrink-0',
      SERVER_STATUS_DOT[status],
      SERVER_STATUS_PULSE[status] && 'animate-pulse',
      className
    )}
  />
);
