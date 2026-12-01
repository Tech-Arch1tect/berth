import React from 'react';
import { cn } from '../../../../shared/utils/cn';
import { theme } from '../../../../shared/theme';

interface InitFieldProps {
  init: boolean;
  onChange: (init: boolean) => void;
  disabled?: boolean;
}

export const InitField: React.FC<InitFieldProps> = ({ init, onChange, disabled }) => (
  <div className="space-y-2">
    <label className="flex cursor-pointer items-center gap-3">
      <input
        type="checkbox"
        checked={init}
        onChange={(e) => onChange(e.target.checked)}
        disabled={disabled}
        className={theme.forms.checkbox}
      />
      <span className={cn('text-sm font-medium', theme.text.muted)}>Run an init process</span>
    </label>
    <p className={cn('text-xs', theme.text.subtle)}>
      Starts the container with a small init process as PID 1 that forwards signals and reaps zombie
      processes (init: true).
    </p>
  </div>
);
