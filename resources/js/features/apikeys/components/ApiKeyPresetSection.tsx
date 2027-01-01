import { TrashIcon } from '@heroicons/react/24/outline';
import type { GrantableServer } from '../../../api/generated/models';
import { BERTH_CODE_PRESET, stackPatternError } from '../../../shared/utils/permissionScopes';
import type { SkippedPermission } from '../../../shared/utils/permissionScopes';
import { API_KEY_PRESETS, presetPermissions } from '../scopeGrants';
import type { PresetState } from '../scopeGrants';

interface ApiKeyPresetSectionProps {
  state: PresetState;
  servers: GrantableServer[];
  skipped: SkippedPermission[];
  onChange: (state: PresetState) => void;
}

export function ApiKeyPresetSection({
  state,
  servers,
  skipped,
  onChange,
}: ApiKeyPresetSectionProps) {
  const patch = (update: Partial<PresetState>) => onChange({ ...state, ...update });

  const setPattern = (index: number, value: string) => {
    patch({
      stackPatterns: state.stackPatterns.map((pattern, i) => (i === index ? value : pattern)),
    });
  };

  const toggleServer = (serverId: number, checked: boolean) => {
    patch({
      serverIds: checked
        ? [...state.serverIds, serverId]
        : state.serverIds.filter((id) => id !== serverId),
    });
  };

  const chosen = state.presetId !== '';

  return (
    <>
      <div className="mb-4">
        <label htmlFor="api-key-preset" className="form-label mb-2">
          Permissions
        </label>
        <select
          id="api-key-preset"
          value={state.presetId}
          onChange={(e) => patch({ presetId: e.target.value })}
          className="w-full form-select"
        >
          <option value="">None, add scopes later</option>
          {API_KEY_PRESETS.map((preset) => (
            <option key={preset.id} value={preset.id}>
              {preset.label}
            </option>
          ))}
        </select>
        {chosen && (
          <p className="mt-1 text-sm text-muted">
            Grants {presetPermissions(state).join(', ')} on the chosen servers and stacks. You can
            change them on the key's Scopes page.
          </p>
        )}
      </div>

      {chosen && (
        <>
          <div className="mb-4">
            <label htmlFor="api-key-stack-pattern-1" className="form-label mb-2">
              Stack patterns
            </label>
            <div className="space-y-2">
              {state.stackPatterns.map((pattern, index) => {
                const patternId = `api-key-stack-pattern-${index + 1}`;
                const error = pattern.length > 0 ? stackPatternError(pattern) : null;
                return (
                  <div key={index}>
                    <div className="flex items-center space-x-2">
                      <label htmlFor={patternId} className="sr-only">
                        {`Stack pattern ${index + 1}`}
                      </label>
                      <input
                        id={patternId}
                        type="text"
                        value={pattern}
                        onChange={(e) => setPattern(index, e.target.value)}
                        className="flex-1 font-mono text-sm form-input"
                        placeholder="prod-*"
                      />
                      {state.stackPatterns.length > 1 && (
                        <button
                          type="button"
                          onClick={() =>
                            patch({
                              stackPatterns: state.stackPatterns.filter((_, i) => i !== index),
                            })
                          }
                          aria-label={`Remove pattern ${index + 1}`}
                          className="inline-flex min-h-[44px] items-center text-sm leading-4 button-danger"
                        >
                          <TrashIcon className="h-4 w-4 mr-1" />
                          Remove
                        </button>
                      )}
                    </div>
                    {error && <p className="mt-1 text-sm text-danger">{error}</p>}
                  </div>
                );
              })}
            </div>
            <button
              type="button"
              onClick={() => patch({ stackPatterns: [...state.stackPatterns, ''] })}
              className="mt-2 inline-flex min-h-[44px] items-center text-sm leading-4 button-secondary"
            >
              Add pattern
            </button>
            <p className="mt-1 text-sm text-muted">
              Use * for all stacks, or patterns like "prod-*".
            </p>
          </div>

          <fieldset className="mb-4">
            <legend className="form-label mb-2">Servers</legend>
            <div className="space-y-2">
              <label className="flex cursor-pointer items-center space-x-3">
                <input
                  type="radio"
                  name="api-key-preset-servers"
                  checked={state.allServers}
                  onChange={() => patch({ allServers: true })}
                  className="form-checkbox"
                />
                <span className="text-sm font-medium text-strong">All servers</span>
              </label>
              <label className="flex cursor-pointer items-center space-x-3">
                <input
                  type="radio"
                  name="api-key-preset-servers"
                  checked={!state.allServers}
                  onChange={() => patch({ allServers: false })}
                  className="form-checkbox"
                />
                <span className="text-sm font-medium text-strong">Individual servers</span>
              </label>
            </div>
            {!state.allServers && (
              <div className="mt-2 max-h-64 space-y-2 overflow-y-auto rounded-md p-3 surface-muted">
                {servers.map((server) => (
                  <label
                    key={server.server_id}
                    className="flex cursor-pointer items-center space-x-3"
                  >
                    <input
                      type="checkbox"
                      checked={state.serverIds.includes(server.server_id)}
                      onChange={(e) => toggleServer(server.server_id, e.target.checked)}
                      className="form-checkbox"
                    />
                    <span className="text-sm text-strong">{server.server_name}</span>
                  </label>
                ))}
              </div>
            )}
          </fieldset>

          {state.presetId === BERTH_CODE_PRESET.id && (
            <div className="mb-4">
              <label className="flex cursor-pointer items-center space-x-3">
                <input
                  type="checkbox"
                  checked={state.fileEditing}
                  onChange={(e) => patch({ fileEditing: e.target.checked })}
                  className="form-checkbox"
                />
                <span className="text-sm font-medium text-strong">Allow file editing</span>
              </label>
              <p className="mt-1 text-xs text-muted">
                Adds files.write; without it the key can only read files.
              </p>
            </div>
          )}

          {skipped.length > 0 && (
            <div className="mb-4 rounded-lg border p-3 surface-warning border-warning">
              <p className="text-sm text-warning-strong">
                Left out because your account cannot grant them:
              </p>
              <ul className="mt-1 list-disc pl-5 text-sm text-warning-strong">
                {skipped.map((skip) => (
                  <li key={`${skip.permission}|${skip.reason}`}>
                    {skip.permission}: {skip.reason}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </>
      )}
    </>
  );
}
