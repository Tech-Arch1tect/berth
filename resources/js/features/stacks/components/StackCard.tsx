import { Link } from '@tanstack/react-router';
import {
  CheckCircleIcon,
  CircleStackIcon,
  ClockIcon,
  FolderIcon,
  ServerIcon,
  XCircleIcon,
} from '@heroicons/react/24/outline';
import type { Stack } from '../../../api/generated/models';
import { cn } from '../../../shared/utils/cn';
import { theme } from '../../../shared/theme';
import { UpdateAvailableBadge } from '../../image-updates/components/UpdateAvailableBadge';
import { useStackImageUpdates } from '../../image-updates/hooks/useStackImageUpdates';
import type { StackListPlace } from '../utils/stackFilters';
import { getStackStatusInfo } from '../utils/statusHelpers';

const TONES = {
  success: {
    icon: CheckCircleIcon,
    track: 'bg-emerald-100 dark:bg-emerald-900/20',
    rest: theme.progress.healthyGradient,
  },
  warning: {
    icon: ClockIcon,
    track: 'bg-amber-100 dark:bg-amber-900/20',
    rest: theme.progress.warning,
  },
  danger: {
    icon: XCircleIcon,
    track: 'bg-red-100 dark:bg-red-900/20',
    rest: theme.progress.unhealthyGradient,
  },
};

interface StackCardProps {
  stack: Stack;
  compact: boolean;
  list: StackListPlace;
}

export function StackCard({ stack, compact, list }: StackCardProps) {
  const { updateCount } = useStackImageUpdates({
    serverid: stack.server_id,
    stackname: stack.name,
  });
  const {
    ready_services: ready = 0,
    required_services: required = 0,
    percentage = 0,
    reasons = [],
  } = stack.health_details ?? {};
  const { tone, label } = getStackStatusInfo(stack.status);
  const { icon: ToneIcon, track, rest } = TONES[tone];
  const status = tone === 'success' || reasons.length === 0 ? label : reasons.join(', ');
  const { stack: cards } = theme.cards;

  const name = (size: string) => (
    <h3 className={cn('truncate', size, theme.text.strong)}>{stack.name}</h3>
  );
  const marks = (size: string) => (
    <>
      <ToneIcon className={cn(size, theme.text[tone])} />
      <UpdateAvailableBadge count={updateCount} variant="compact" />
    </>
  );

  return (
    <Link
      to="/servers/$serverid/stacks/$stackname"
      params={{ serverid: String(stack.server_id), stackname: stack.name }}
      state={{ stackList: list }}
      title={compact ? status : undefined}
      className={
        compact
          ? cn(cards.compact.base, cards.compact[tone], cards.compact.lift, 'space-y-2 p-3')
          : cn(cards.normal.base, cards.normal.hover, 'p-5')
      }
    >
      {compact ? (
        <>
          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2">
              <CircleStackIcon className={cn('h-4 w-4 shrink-0', theme.text[tone])} />
              {name('text-sm font-semibold')}
            </div>
            <div className="flex shrink-0 items-center gap-1.5">{marks('h-3.5 w-3.5')}</div>
          </div>
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className={cn('truncate', theme.text.subtle)}>{stack.server_name}</span>
            <span
              className={cn('shrink-0 font-semibold', theme.text.strong)}
              title="Services ready"
            >{`${ready}/${required}`}</span>
          </div>
        </>
      ) : (
        <>
          <div className="mb-4">
            <div className="mb-1 flex items-center justify-between text-xs">
              <span className={theme.text.subtle}>Health Status</span>
              <span className={cn('font-medium', theme.text[tone])}>{label}</span>
            </div>
            <div className={cn('flex h-2.5 overflow-hidden rounded-full', track)}>
              <div className={theme.progress.healthyGradient} style={{ width: `${percentage}%` }} />
              {required > 0 && percentage < 100 && (
                <div className={rest} style={{ width: `${100 - percentage}%` }} />
              )}
            </div>
            {tone !== 'success' && (
              <p className={cn('mt-1 text-right text-xs', theme.text.subtle)}>{status}</p>
            )}
          </div>

          <div className="mb-4 flex items-start justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3">
              <div
                className={cn(theme.icon.squareMd, theme.intent[tone].icon, 'shrink-0 shadow-md')}
              >
                <CircleStackIcon className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                {name('mb-1 text-lg font-bold')}
                <p className={cn('flex items-center gap-2 text-xs', theme.text.muted)}>
                  <ServerIcon className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">{stack.server_name}</span>
                </p>
              </div>
            </div>
            <div className="flex shrink-0 flex-col items-end gap-2">{marks('h-5 w-5')}</div>
          </div>

          <div
            className={cn(
              'mb-3 flex items-center justify-between pb-3',
              theme.cards.sectionDivider
            )}
          >
            <div>
              <div className={cn('text-xs font-medium', theme.text.subtle)}>Services ready</div>
              <div
                className={cn('text-lg font-bold', theme.text.strong)}
              >{`${ready}/${required}`}</div>
            </div>
            <div className={cn('text-2xl font-bold', theme.text[tone])}>{`${percentage}%`}</div>
          </div>

          <p className={cn('flex items-center gap-2 font-mono text-xs', theme.text.subtle)}>
            <FolderIcon className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">{stack.compose_file}</span>
          </p>
        </>
      )}
    </Link>
  );
}
