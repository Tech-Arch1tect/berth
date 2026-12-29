import type { ReactNode } from 'react';
import { cn } from '../../../../shared/utils/cn';
import { theme } from '../../../../shared/theme';
import { hasEnvVars } from '../../utils/composeNormaliser';
import { RemoveButton } from './FieldSection';

interface EntryCardProps {
  written?: string;
  removeLabel: string;
  onRemove: () => void;
  disabled?: boolean;
  children: ReactNode;
}

export function EntryCard({ written, removeLabel, onRemove, disabled, children }: EntryCardProps) {
  return (
    <div className={cn('space-y-2 rounded-lg p-3', theme.surface.subtle)}>
      {hasEnvVars(written) && (
        <p className={cn('font-mono text-xs', theme.text.subtle)}>Original: {written}</p>
      )}
      <div className="flex items-end gap-2">
        <div className="grid flex-1 grid-cols-2 gap-2 lg:grid-cols-4">{children}</div>
        <RemoveButton label={removeLabel} onClick={onRemove} disabled={disabled} />
      </div>
    </div>
  );
}
