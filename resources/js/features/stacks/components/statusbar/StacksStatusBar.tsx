import { UpdatedAgo } from '../../../../shared/components/UpdatedAgo';
import { cn } from '../../../../shared/utils/cn';
import { theme } from '../../../../shared/theme';

interface StacksStatusBarProps {
  filteredCount: number;
  totalCount: number;
  updatedAt: number;
  activeFilterCount: number;
}

export const StacksStatusBar: React.FC<StacksStatusBarProps> = ({
  filteredCount,
  totalCount,
  updatedAt,
  activeFilterCount,
}) => {
  const isFiltered = filteredCount !== totalCount;

  return (
    <div className={cn('h-6 px-3 flex items-center justify-between text-xs', theme.surface.muted)}>
      {/* Left side */}
      <div className="flex items-center gap-4">
        {/* Stack count */}
        <div className={theme.text.muted}>
          <span>Showing </span>
          <span
            className={
              isFiltered
                ? 'text-teal-600 dark:text-teal-400 font-medium'
                : 'text-emerald-600 dark:text-emerald-400 font-medium'
            }
          >
            {filteredCount}
          </span>
          {isFiltered && (
            <>
              <span className={theme.text.subtle}> of </span>
              <span>{totalCount}</span>
            </>
          )}
          <span className={cn('ml-1', theme.text.subtle)}>
            {filteredCount === 1 ? 'stack' : 'stacks'}
          </span>
        </div>

        {/* Active filters indicator */}
        {activeFilterCount > 0 && (
          <div className="flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-teal-500" />
            <span className="text-teal-600 dark:text-teal-400">
              {activeFilterCount} {activeFilterCount === 1 ? 'filter' : 'filters'} active
            </span>
          </div>
        )}
      </div>

      <UpdatedAgo at={updatedAt} />
    </div>
  );
};
