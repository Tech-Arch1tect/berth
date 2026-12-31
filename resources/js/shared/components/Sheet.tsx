import { useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { XMarkIcon } from '@heroicons/react/24/outline';
import { useModalFocus } from '../hooks/useModalFocus';
import { theme } from '../theme';
import { cn } from '../utils/cn';

interface SheetProps {
  label: string;
  onClose: () => void;
  header?: ReactNode;
  tall?: boolean;
  children: ReactNode;
}

export function Sheet({ label, onClose, header, tall = false, children }: SheetProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  useModalFocus(panelRef, true, onClose);

  return createPortal(
    <div className="fixed inset-0 z-50">
      <div aria-hidden onClick={onClose} className="absolute inset-0 bg-black/40" />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label={label}
        tabIndex={-1}
        className={cn(
          'absolute inset-x-0 bottom-0 flex flex-col overflow-hidden rounded-t-2xl bg-white pb-[env(safe-area-inset-bottom)] shadow-xl outline-none dark:bg-zinc-900',
          tall ? 'top-12' : 'max-h-[85dvh]'
        )}
      >
        {header && (
          <div className="flex shrink-0 items-center justify-between border-b border-zinc-200 px-4 py-3 dark:border-zinc-800">
            {header}
            <button
              type="button"
              aria-label="Close"
              onClick={onClose}
              className={cn(
                'flex h-11 w-11 items-center justify-center',
                theme.buttons.ghost,
                theme.text.muted
              )}
            >
              <XMarkIcon className="h-5 w-5" />
            </button>
          </div>
        )}
        <div className="min-h-0 flex-1 overflow-y-auto">{children}</div>
      </div>
    </div>,
    document.body
  );
}
