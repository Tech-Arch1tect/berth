import React, { useState } from 'react';
import { TrashIcon } from '@heroicons/react/24/outline';
import { cn } from '../../../../shared/utils/cn';
import { theme } from '../../../../shared/theme';

interface SecretsFieldProps {
  attached: string[];
  longFormCount: number;
  available: string[];
  variables: Record<string, string>;
  error: string | null;
  onAttach: (name: string) => void;
  onDetach: (name: string) => void;
  onVariableChange: (name: string, variable: string) => void;
  disabled?: boolean;
}

export const SecretsField: React.FC<SecretsFieldProps> = ({
  attached,
  longFormCount,
  available,
  variables,
  error,
  onAttach,
  onDetach,
  onVariableChange,
  disabled,
}) => {
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const attachable = available.filter((name) => !attached.includes(name));
  const editable = longFormCount === 0;

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <label className={cn('text-sm font-medium', theme.text.muted)}>Secrets</label>
        {editable && attachable.length > 0 && (
          <select
            aria-label="Attach a secret"
            value=""
            onChange={(e) => e.target.value && onAttach(e.target.value)}
            disabled={disabled}
            className={cn(theme.forms.compact.selectSmall)}
          >
            <option value="">+ Attach secret</option>
            {attachable.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>
        )}
      </div>
      {!editable && (
        <p className={cn('text-xs', theme.text.subtle)}>
          This service sets target, uid, gid or mode on its secrets; edit the compose file directly
          to change them.
        </p>
      )}
      {error && <p className={cn('text-xs', theme.intent.danger.textMuted)}>{error}</p>}
      {attached.length === 0 && longFormCount === 0 ? (
        <p className={cn('text-sm italic', theme.text.muted)}>No secrets attached</p>
      ) : (
        <div className="space-y-2">
          {attached.map((name) => (
            <div
              key={name}
              className={cn('flex flex-wrap items-end gap-3 rounded-lg p-3', theme.surface.muted)}
            >
              <div className="min-w-0">
                <span className={cn('block text-xs mb-1', theme.text.subtle)}>Secret</span>
                <span className={cn('font-mono text-sm', theme.text.strong)}>{name}</span>
                <span className={cn('block font-mono text-xs', theme.text.subtle)}>
                  /run/secrets/{name}
                </span>
              </div>
              <div className="flex-1 min-w-[12rem]">
                <label
                  htmlFor={`secret-variable-${name}`}
                  className={cn('block text-xs mb-1', theme.text.subtle)}
                >
                  Environment variable with the path (optional)
                </label>
                <input
                  id={`secret-variable-${name}`}
                  type="text"
                  value={drafts[name] ?? variables[name] ?? ''}
                  placeholder="POSTGRES_PASSWORD_FILE"
                  onChange={(e) => setDrafts({ ...drafts, [name]: e.target.value })}
                  onBlur={() => {
                    const draft = drafts[name];
                    if (draft !== undefined && draft.trim() !== (variables[name] ?? '')) {
                      onVariableChange(name, draft.trim());
                    }
                    const { [name]: _, ...rest } = drafts;
                    setDrafts(rest);
                  }}
                  disabled={disabled || !editable}
                  className={cn('w-full font-mono', theme.forms.compact.input)}
                />
              </div>
              {editable && (
                <button
                  type="button"
                  onClick={() => onDetach(name)}
                  disabled={disabled}
                  aria-label={`Detach ${name}`}
                  className={cn('p-2 rounded', theme.buttons.ghost)}
                >
                  <TrashIcon className="w-4 h-4" />
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
