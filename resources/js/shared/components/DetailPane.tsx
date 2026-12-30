import type { ReactNode } from 'react';
import { XMarkIcon } from '@heroicons/react/24/outline';
import { useIsDesktop } from '../hooks/useMediaQuery';
import { theme } from '../theme';
import { cn } from '../utils/cn';

interface DetailPaneProps {
  onClose: () => void;
  className?: string;
  children: ReactNode;
}

export function DetailPanel({
  title,
  onClose,
  children,
}: Omit<DetailPaneProps, 'className'> & { title: string }) {
  return (
    <section
      aria-label={title}
      className="flex h-full w-full flex-col border-l border-zinc-200 bg-white dark:border-zinc-700 dark:bg-zinc-900"
    >
      <div className="flex shrink-0 items-center justify-between border-b border-zinc-200 bg-zinc-50 px-4 dark:border-zinc-700 dark:bg-zinc-800/50">
        <h2 className={cn('text-sm font-semibold', theme.text.strong)}>{title}</h2>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className={cn(
            'flex h-11 w-11 items-center justify-center',
            theme.buttons.ghost,
            theme.text.muted
          )}
        >
          <XMarkIcon className="h-5 w-5" />
        </button>
      </div>
      <div className="min-h-0 flex-1 overflow-auto p-4">{children}</div>
    </section>
  );
}

export function DetailPane({ onClose, className, children }: DetailPaneProps) {
  if (useIsDesktop()) {
    return (
      <div className={cn('w-[400px] flex-shrink-0 overflow-hidden', className)}>{children}</div>
    );
  }
  return (
    <div className="fixed inset-0 z-[60]">
      <button
        type="button"
        aria-label="Close details"
        onClick={onClose}
        className="absolute inset-0 bg-black/40"
      />
      <div className="absolute inset-x-0 bottom-0 top-12 overflow-hidden rounded-t-2xl bg-white shadow-xl dark:bg-zinc-900">
        {children}
      </div>
    </div>
  );
}
