import type { ReactNode } from 'react';
import { formatDistanceToNow } from 'date-fns';
import { ArrowUpCircleIcon, ExclamationTriangleIcon } from '@heroicons/react/24/outline';
import type { ImageUpdate } from '../../../api/generated/models';
import { cn } from '../../../shared/utils/cn';
import { countOf } from '../../../shared/utils/formatters';

interface ImageUpdateBannerProps {
  updates: ImageUpdate[];
  lastChecked: string | null;
  onViewDetails: () => void;
}

function describeServices(names: string[]): string {
  if (names.length === 1) return `Image update available for ${names[0]}`;
  if (names.length <= 3) {
    return `Image updates available for ${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
  }
  return `Image updates available for ${names.length} services`;
}

export function ImageUpdateBanner({ updates, lastChecked, onViewDetails }: ImageUpdateBannerProps) {
  const services = [
    ...new Set(
      updates
        .filter((update) => !update.check_error && update.update_available)
        .map((update) => update.container_name)
    ),
  ];
  const failed = updates.filter((update) => update.check_error).length;

  const strip = (tone: 'info' | 'warning', Icon: typeof ArrowUpCircleIcon, text: ReactNode) => {
    const textStrong = `text-${tone}-strong`;
    return (
      <div className={`flex items-center gap-3 border-b px-4 py-2 border-${tone} surface-${tone}`}>
        <Icon className={cn('h-5 w-5 shrink-0', textStrong)} />
        <p className={cn('min-w-0 flex-1 text-sm', textStrong)}>{text}</p>
        <button
          type="button"
          onClick={onViewDetails}
          className={cn(
            'min-h-11 shrink-0 rounded-lg px-3 text-xs font-semibold hover:bg-black/5 pointer-fine:min-h-9 dark:hover:bg-white/10',
            textStrong
          )}
        >
          View
        </button>
      </div>
    );
  };

  return (
    <>
      {services.length > 0 &&
        strip(
          'info',
          ArrowUpCircleIcon,
          <>
            {describeServices(services)}
            {lastChecked && (
              <span className="ml-2 hidden text-xs sm:inline text-info">{`checked ${formatDistanceToNow(new Date(lastChecked), { addSuffix: true })}`}</span>
            )}
          </>
        )}
      {failed > 0 &&
        strip(
          'warning',
          ExclamationTriangleIcon,
          `${countOf(failed, 'image update check')} failed`
        )}
    </>
  );
}
