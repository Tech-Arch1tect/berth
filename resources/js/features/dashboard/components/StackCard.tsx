import { Link } from '@tanstack/react-router';
import {
  ServerIcon,
  CircleStackIcon,
  CheckCircleIcon,
  ClockIcon,
  XCircleIcon,
  FolderIcon,
} from '@heroicons/react/24/outline';
import { cn } from '../../../shared/utils/cn';
import { theme } from '../../../shared/theme';
import type { Stack } from '../../../api/generated/models';
import { useStackImageUpdates } from '../../image-updates/hooks/useStackImageUpdates';
import { UpdateAvailableBadge } from '../../image-updates/components';
import { getStackStatusInfo, type StackTone } from '../../stacks/utils/statusHelpers';

const toneIcons: Record<StackTone, typeof CheckCircleIcon> = {
  success: CheckCircleIcon,
  warning: ClockIcon,
  danger: XCircleIcon,
};

const toneTracks: Record<StackTone, string> = {
  success: 'bg-emerald-100 dark:bg-emerald-900/20',
  warning: 'bg-amber-100 dark:bg-amber-900/20',
  danger: 'bg-red-100 dark:bg-red-900/20',
};

const toneRemainders: Record<StackTone, string> = {
  success: theme.progress.healthyGradient,
  warning: theme.progress.warning,
  danger: theme.progress.unhealthyGradient,
};

interface StackCardProps {
  stack: Stack;
  compact?: boolean;
}

export const StackCard: React.FC<StackCardProps> = ({ stack, compact = false }) => {
  const { updateCount } = useStackImageUpdates({
    serverid: stack.server_id,
    stackname: stack.name,
    enabled: true,
  });

  const healthDetails = stack.health_details;
  const { tone, label } = getStackStatusInfo(stack.status);
  const ToneIcon = toneIcons[tone];
  const readyServices = healthDetails?.ready_services ?? 0;
  const requiredServices = healthDetails?.required_services ?? 0;
  const readyPercentage = healthDetails?.percentage ?? 0;
  const remainingPercentage = requiredServices > 0 ? 100 - readyPercentage : 0;
  const statusTitle =
    tone === 'success' || !healthDetails?.reasons.length ? label : healthDetails.reasons.join(', ');

  if (compact) {
    return (
      <Link
        to="/servers/$serverid/stacks/$stackname"
        params={{ serverid: String(stack.server_id), stackname: stack.name }}
        className={cn(
          theme.cards.stack.compact.base,
          theme.cards.stack.compact[tone],
          theme.cards.stack.compact.lift
        )}
        title={statusTitle}
      >
        <div className="p-3 pb-4">
          <div className="flex items-start justify-between gap-2 mb-2">
            <div className="flex items-center gap-2 min-w-0 flex-1">
              <CircleStackIcon className={cn('h-4 w-4 flex-shrink-0', theme.text[tone])} />
              <h3 className={cn('truncate text-sm font-semibold', theme.text.strong)}>
                {stack.name}
              </h3>
            </div>
            <div className="flex items-center gap-1.5 flex-shrink-0">
              <ToneIcon className={cn('h-3.5 w-3.5', theme.text[tone])} />
              <UpdateAvailableBadge count={updateCount} variant="compact" />
            </div>

            <div className="flex items-center justify-between text-xs">
              <span className={cn('truncate', theme.text.subtle)}>{stack.server_name}</span>
              <span
                className={cn('font-semibold ml-2 flex-shrink-0', theme.text.strong)}
                title="Services ready"
              >
                {readyServices}/{requiredServices}
              </span>
            </div>
          </div>
        </div>
      </Link>
    );
  }

  return (
    <Link
      to="/servers/$serverid/stacks/$stackname"
      params={{ serverid: String(stack.server_id), stackname: stack.name }}
      className={cn(theme.cards.stack.normal.base, theme.cards.stack.normal.hover)}
    >
      <div className="p-5">
        <div className="mb-4">
          <div className="flex items-center justify-between text-xs mb-1">
            <span className={cn(theme.text.subtle)}>Health Status</span>
            <span className={cn('font-medium', theme.text[tone])}>{label}</span>
          </div>
          <div className={cn('relative h-2.5 overflow-hidden rounded-full flex', toneTracks[tone])}>
            <div
              className={theme.progress.healthyGradient}
              style={{ width: `${readyPercentage}%` }}
            />
            {remainingPercentage > 0 && (
              <div className={toneRemainders[tone]} style={{ width: `${remainingPercentage}%` }} />
            )}
          </div>
          {tone !== 'success' && (
            <div className="mt-1 text-xs text-right">
              <span className={cn(theme.text.subtle)}>{statusTitle}</span>
            </div>
          )}
        </div>

        {/* Header with name and status */}
        <div className="flex items-start justify-between gap-3 mb-4">
          <div className="flex items-center space-x-3 min-w-0 flex-1">
            <div
              className={cn(
                theme.icon.squareMd,
                theme.intent[tone].icon,
                'shadow-md flex-shrink-0'
              )}
            >
              <CircleStackIcon className="h-5 w-5" />
            </div>
            <div className="min-w-0 flex-1">
              <h3 className={cn('truncate text-lg font-bold mb-1', theme.text.strong)}>
                {stack.name}
              </h3>
              <div className="flex items-center space-x-2 text-xs">
                <ServerIcon className={cn('h-3.5 w-3.5 flex-shrink-0', theme.text.subtle)} />
                <span className={cn('truncate', theme.text.muted)}>{stack.server_name}</span>
              </div>
            </div>
          </div>
          <div className="flex flex-col items-end gap-2 flex-shrink-0">
            {/* Icon-only health indicator */}
            <ToneIcon className={cn('h-5 w-5', theme.text[tone])} title={statusTitle} />
            <UpdateAvailableBadge count={updateCount} variant="compact" />
          </div>
        </div>

        {/* Container count */}
        <div
          className={cn('flex items-center justify-between mb-3 pb-3', theme.cards.sectionDivider)}
        >
          <div className="flex items-center gap-2">
            <div
              className={cn(
                'flex items-center justify-center h-8 w-8 rounded-lg',
                theme.intent[tone].surface
              )}
            >
              <ServerIcon className={cn('h-4 w-4', theme.text[tone])} />
            </div>
            <div>
              <div className={cn('text-xs font-medium', theme.text.subtle)}>Services ready</div>
              <div className={cn('text-lg font-bold', theme.text.strong)}>
                {readyServices}/{requiredServices}
              </div>
            </div>
          </div>
          <div className="text-right">
            <div className={cn('text-2xl font-bold', theme.text[tone])}>{readyPercentage}%</div>
          </div>
        </div>

        {/* Compose file path */}
        <div className="flex items-center space-x-2">
          <FolderIcon className={cn('h-3.5 w-3.5 flex-shrink-0', theme.text.subtle)} />
          <p className={cn('truncate font-mono text-xs', theme.text.subtle)}>
            {stack.compose_file}
          </p>
        </div>
      </div>
    </Link>
  );
};
