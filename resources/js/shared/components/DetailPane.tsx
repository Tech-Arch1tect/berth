import type { ReactNode } from 'react';
import { useIsDesktop } from '../hooks/useMediaQuery';

export function DetailPane({ onClose, children }: { onClose: () => void; children: ReactNode }) {
  if (useIsDesktop()) {
    return <div className="w-[400px] flex-shrink-0 overflow-hidden">{children}</div>;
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
