import {
  ArrowPathIcon,
  CheckCircleIcon,
  ExclamationTriangleIcon,
  MinusCircleIcon,
  PauseCircleIcon,
  XCircleIcon,
} from '@heroicons/react/24/outline';
import { cn } from '../../../shared/utils/cn';

type Presentation = { label: string; className: string; icon: typeof CheckCircleIcon };

const SUCCESS = 'text-emerald-700 dark:text-emerald-400';
const FAILURE = 'text-red-700 dark:text-red-400';
const WARNING = 'text-amber-700 dark:text-amber-400';
const ACTIVE = 'text-sky-700 dark:text-sky-400';
const NEUTRAL = 'text-zinc-600 dark:text-zinc-400';

const PRESENTATION: Record<string, Presentation> = {
  running: { label: 'Running', className: ACTIVE, icon: ArrowPathIcon },
  succeeded: { label: 'Succeeded', className: SUCCESS, icon: CheckCircleIcon },
  partial: { label: 'Servers skipped', className: WARNING, icon: ExclamationTriangleIcon },
  failed: { label: 'Failed', className: FAILURE, icon: XCircleIcon },
  unfinished: { label: 'Window ended', className: WARNING, icon: ExclamationTriangleIcon },
  stopped: { label: 'Stopped by pause', className: WARNING, icon: PauseCircleIcon },
  interrupted: { label: 'Interrupted', className: WARNING, icon: ExclamationTriangleIcon },
  missed: { label: 'Missed', className: WARNING, icon: ExclamationTriangleIcon },
  skipped: { label: 'Skipped', className: NEUTRAL, icon: MinusCircleIcon },
  pending: { label: 'Waiting', className: NEUTRAL, icon: MinusCircleIcon },
  not_reached: { label: 'Not reached', className: NEUTRAL, icon: MinusCircleIcon },
};

export function RunOutcomeBadge({ outcome }: { outcome: string }) {
  const presentation = PRESENTATION[outcome] ?? {
    label: outcome,
    className: NEUTRAL,
    icon: ExclamationTriangleIcon,
  };
  const Icon = presentation.icon;
  return (
    <span
      className={cn('inline-flex items-center gap-1 text-sm font-medium', presentation.className)}
    >
      <Icon className={cn('w-4 h-4', outcome === 'running' && 'animate-spin')} aria-hidden />
      {presentation.label}
    </span>
  );
}
