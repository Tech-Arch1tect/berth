import { TrashIcon } from '@heroicons/react/24/outline';
import type { GrantableServer } from '../../../api/generated/models';
import { Banner } from '../../../shared/components/Banner';
import { Button } from '../../../shared/components/Button';
import {
  CheckboxField,
  RadioField,
  SelectField,
  TextField,
} from '../../../shared/components/TextField';
import { BERTH_CODE_PRESET, stackPatternError } from '../../../shared/utils/permissionScopes';
import type { SkippedPermission } from '../../../shared/utils/permissionScopes';
import { API_KEY_PRESETS, presetPermissions } from '../scopeGrants';
import type { PresetState } from '../scopeGrants';

const SERVER_CHOICES = [
  ['all', 'All servers'],
  ['individual', 'Individual servers'],
] as const;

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
  const { presetId, stackPatterns, allServers, serverIds, fileEditing } = state;
  const patch = (update: Partial<PresetState>) => onChange({ ...state, ...update });
  const chosen = presetId !== '';

  return (
    <>
      <SelectField
        label="Permissions"
        value={presetId}
        onChange={(id) => patch({ presetId: id })}
        hint={
          chosen
            ? `Grants ${presetPermissions(state).join(', ')} on the chosen servers and stacks. You can change them on the key's Scopes page.`
            : undefined
        }
      >
        <option value="">None, add scopes later</option>
        {API_KEY_PRESETS.map((preset) => (
          <option key={preset.id} value={preset.id}>
            {preset.label}
          </option>
        ))}
      </SelectField>

      {chosen && (
        <>
          <fieldset className="space-y-2">
            <legend className="form-label">Stack patterns</legend>
            {stackPatterns.map((pattern, index) => (
              <div key={index} className="flex items-start gap-2">
                <div className="flex-1">
                  <TextField
                    label={`Stack pattern ${index + 1}`}
                    labelClassName="sr-only"
                    mono
                    placeholder="prod-*"
                    value={pattern}
                    error={(pattern && stackPatternError(pattern)) || undefined}
                    onChange={(value) =>
                      patch({
                        stackPatterns: stackPatterns.map((old, i) => (i === index ? value : old)),
                      })
                    }
                  />
                </div>
                {stackPatterns.length > 1 && (
                  <Button
                    tone="danger"
                    icon={TrashIcon}
                    aria-label={`Remove pattern ${index + 1}`}
                    className="mt-1"
                    onClick={() =>
                      patch({ stackPatterns: stackPatterns.filter((_, i) => i !== index) })
                    }
                  >
                    Remove
                  </Button>
                )}
              </div>
            ))}
            <Button onClick={() => patch({ stackPatterns: [...stackPatterns, ''] })}>
              Add pattern
            </Button>
            <p className="text-xs text-subtle">Use * for all stacks, or patterns like "prod-*".</p>
          </fieldset>

          <div>
            <RadioField
              label="Servers"
              options={SERVER_CHOICES}
              value={allServers ? 'all' : 'individual'}
              onChange={(choice) => patch({ allServers: choice === 'all' })}
            />
            {!allServers && (
              <div
                role="group"
                aria-label="Chosen servers"
                className="max-h-64 overflow-y-auto rounded-md px-3 surface-muted"
              >
                {servers.map(({ server_id, server_name }) => (
                  <CheckboxField
                    key={server_id}
                    label={server_name}
                    value={serverIds.includes(server_id)}
                    onChange={(checked) =>
                      patch({
                        serverIds: checked
                          ? [...serverIds, server_id]
                          : serverIds.filter((id) => id !== server_id),
                      })
                    }
                  />
                ))}
              </div>
            )}
          </div>

          {presetId === BERTH_CODE_PRESET.id && (
            <CheckboxField
              label="Allow file editing"
              hint="Adds files.write; without it the key can only read files."
              value={fileEditing}
              onChange={(checked) => patch({ fileEditing: checked })}
            />
          )}

          {skipped.length > 0 && (
            <Banner tone="warning">
              <p>Left out because your account cannot grant them:</p>
              <ul className="mt-1 list-disc pl-5">
                {skipped.map(({ permission, reason }) => (
                  <li key={`${permission}|${reason}`}>{`${permission}: ${reason}`}</li>
                ))}
              </ul>
            </Banner>
          )}
        </>
      )}
    </>
  );
}
