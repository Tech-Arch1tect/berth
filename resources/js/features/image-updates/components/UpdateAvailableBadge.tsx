import React from 'react';
import { ArrowUpCircleIcon } from '@heroicons/react/24/outline';
import { cn } from '../../../shared/utils/cn';
import { countOf } from '../../../shared/utils/formatters';

interface UpdateAvailableBadgeProps {
  count: number;
  variant?: 'default' | 'compact';
  className?: string;
}

export const UpdateAvailableBadge: React.FC<UpdateAvailableBadgeProps> = ({
  count,
  variant = 'default',
  className,
}) => {
  if (!count || count <= 0) return null;

  return (
    <span
      className={cn(
        'tag tag-info',
        variant === 'compact' ? 'text-xs px-2 py-0.5' : 'text-sm px-2.5 py-1',
        className
      )}
      title={`${countOf(count, 'update')} available`}
    >
      <ArrowUpCircleIcon className="h-3.5 w-3.5" />
      <span>{countOf(count, 'update')}</span>
    </span>
  );
};
