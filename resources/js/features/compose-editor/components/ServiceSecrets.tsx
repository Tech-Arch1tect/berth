import { useState } from 'react';
import { useGetApiV1ServersServeridStacksStacknameSecrets } from '../../../api/generated/secrets/secrets';
import { TextField } from '../../../shared/components/TextField';
import { cn } from '../../../shared/utils/cn';
import { theme } from '../../../shared/theme';
import { without } from '../utils/fields';
import { useComposeEditor } from './ComposeEditorProvider';
import { AddSelect, FieldSection, RemoveButton } from './primitives/FieldSection';

interface ServiceSecretsProps {
  serverId: number;
  stackName: string;
  serviceName: string;
  environment: Record<string, string>;
  onEnvironmentChange: (environment: Record<string, string>) => void;
}

const mountedPath = (name: string) => `/run/secrets/${name}`;

export function ServiceSecrets({
  serverId,
  stackName,
  serviceName,
  environment,
  onEnvironmentChange,
}: ServiceSecretsProps) {
  const { getServiceConfig, updateService, getResources, setResources } = useComposeEditor();
  const stored =
    useGetApiV1ServersServeridStacksStacknameSecrets(serverId, stackName).data?.data?.secrets ?? [];
  const [error, setError] = useState<string | null>(null);

  const entries = getServiceConfig(serviceName)?.secrets ?? [];
  const attached = entries.filter((entry) => typeof entry === 'string');
  const editable = attached.length === entries.length;
  const declared = getResources('secrets');
  const available = new Set([...stored.map(({ name }) => name), ...Object.keys(declared)]);
  const variableFor = (name: string) =>
    Object.keys(environment).find((key) => environment[key] === mountedPath(name)) ?? '';

  const attach = (name: string) => {
    const path = stored.find((secret) => secret.name === name)?.path;
    const declaration = declared[name];
    if (declaration && path && declaration.file !== path) {
      setError(
        `The compose file already declares ${name} with a different source; change or delete that declaration in the Secrets section first.`
      );
      return;
    }
    setError(null);
    if (!declaration && path) setResources('secrets', { ...declared, [name]: { file: path } });
    updateService(serviceName, { secrets: [...attached, name] });
  };

  const detach = (name: string) => {
    setError(null);
    updateService(serviceName, { secrets: attached.filter((entry) => entry !== name) });
    const variable = variableFor(name);
    if (variable) onEnvironmentChange(without(environment, variable));
  };

  return (
    <FieldSection
      title="Secrets"
      empty={entries.length === 0 && 'No secrets attached'}
      action={
        editable && (
          <AddSelect
            label="Attach a secret"
            options={[...available].filter((name) => !attached.includes(name)).sort()}
            onAdd={attach}
          />
        )
      }
    >
      {!editable && (
        <p className={cn('text-xs', theme.text.subtle)}>
          This service sets target, uid, gid or mode on its secrets; edit the compose file directly
          to change them.
        </p>
      )}
      {error && <p className={cn('text-xs', theme.intent.danger.textMuted)}>{error}</p>}
      {attached.map((name) => (
        <div
          key={name}
          className={cn('flex flex-wrap items-end gap-3 rounded-lg p-3', theme.surface.subtle)}
        >
          <div className="min-w-0">
            <span className={cn('block font-mono text-sm', theme.text.strong)}>{name}</span>
            <span className={cn('block font-mono text-xs', theme.text.subtle)}>
              {mountedPath(name)}
            </span>
          </div>
          <div className="min-w-[12rem] flex-1">
            <VariableInput
              value={variableFor(name)}
              disabled={!editable}
              onCommit={(variable) => {
                const others = without(environment, variableFor(name));
                onEnvironmentChange(
                  variable ? { ...others, [variable]: mountedPath(name) } : others
                );
              }}
            />
          </div>
          {editable && <RemoveButton label={`Detach ${name}`} onClick={() => detach(name)} />}
        </div>
      ))}
    </FieldSection>
  );
}

interface VariableInputProps {
  value: string;
  disabled: boolean;
  onCommit: (variable: string) => void;
}

function VariableInput({ value, disabled, onCommit }: VariableInputProps) {
  const [draft, setDraft] = useState<string>();
  return (
    <TextField
      label="Environment variable with the path (optional)"
      compact
      mono
      placeholder="POSTGRES_PASSWORD_FILE"
      value={draft ?? value}
      onChange={setDraft}
      onBlur={() => {
        if (draft !== undefined && draft.trim() !== value) onCommit(draft.trim());
        setDraft(undefined);
      }}
      disabled={disabled}
    />
  );
}
