import React from 'react';
import { UpdatedAgo } from '../../../../shared/components/UpdatedAgo';
import { HealthSummary } from '../../types';
import { cn } from '../../../../shared/utils/cn';
import { theme } from '../../../../shared/theme';

interface DashboardStatusBarProps {
  healthSummary: HealthSummary;
  updatedAt: number;
  isLoading: boolean;
}

export const DashboardStatusBar: React.FC<DashboardStatusBarProps> = ({
  healthSummary,
  updatedAt,
  isLoading,
}) => {
  return (
    <div className={cn('h-6 px-3 flex items-center justify-between text-xs', theme.surface.muted)}>
      {/* Left side */}
      <div className="flex items-center gap-4">
        {/* Live indicator */}
        <div className="flex items-center gap-1.5">
          <span
            className={cn(
              'w-2 h-2 rounded-full',
              isLoading ? 'bg-amber-500 animate-pulse' : 'bg-emerald-500'
            )}
          />
          <span className={theme.text.muted}>{isLoading ? 'Loading...' : 'Live'}</span>
        </div>

        {/* Server counts */}
        <div className={theme.text.muted}>
          <span
            className={
              healthSummary.serversOnline === healthSummary.totalActiveServers &&
              healthSummary.totalActiveServers > 0
                ? 'text-emerald-600 dark:text-emerald-400'
                : ''
            }
          >
            {healthSummary.serversOnline}
          </span>
          <span className={theme.text.subtle}>/</span>
          <span>{healthSummary.totalActiveServers}</span>
          <span className={cn('ml-1', theme.text.subtle)}>servers online</span>
        </div>

        {/* Stack counts */}
        <div className={theme.text.muted}>
          <span
            className={
              healthSummary.healthyStacks === healthSummary.totalStacks &&
              healthSummary.totalStacks > 0
                ? 'text-emerald-600 dark:text-emerald-400'
                : ''
            }
          >
            {healthSummary.healthyStacks}
          </span>
          <span className={theme.text.subtle}>/</span>
          <span>{healthSummary.totalStacks}</span>
          <span className={cn('ml-1', theme.text.subtle)}>stacks healthy</span>
        </div>
      </div>

      {/* Right side */}
      <div className="flex items-center gap-4">
        {healthSummary.startingStacks > 0 && (
          <div className="flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-amber-500" />
            <span className="text-amber-600 dark:text-amber-400">
              {healthSummary.startingStacks} starting
            </span>
          </div>
        )}
        {/* Alerts */}
        {healthSummary.unhealthyStacks > 0 && (
          <div className="flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-red-500" />
            <span className="text-red-600 dark:text-red-400">
              {healthSummary.unhealthyStacks} alert{healthSummary.unhealthyStacks !== 1 ? 's' : ''}
            </span>
          </div>
        )}

        <UpdatedAgo at={updatedAt} />
      </div>
    </div>
  );
};
