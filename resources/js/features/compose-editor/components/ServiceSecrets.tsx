import React, { useState } from 'react';
import { useGetApiV1ServersServeridStacksStacknameSecrets } from '../../../api/generated/secrets/secrets';
import { useComposeEditor } from './ComposeEditorProvider';
import { SecretsField } from './fields/SecretsField';

interface ServiceSecretsProps {
  serverId: number;
  stackName: string;
  serviceName: string;
  environment: Record<string, string>;
  onEnvironmentChange: (environment: Record<string, string>) => void;
  disabled?: boolean;
}

const mountedPath = (name: string) => `/run/secrets/${name}`;

export const ServiceSecrets: React.FC<ServiceSecretsProps> = ({
  serverId,
  stackName,
  serviceName,
  environment,
  onEnvironmentChange,
  disabled,
}) => {
  const { state, getServiceConfig, updateService, getEffectiveSecrets, setSecrets } =
    useComposeEditor();
  const stored = useGetApiV1ServersServeridStacksStacknameSecrets(serverId, stackName).data?.data
    ?.secrets;
  const [error, setError] = useState<string | null>(null);

  const entries = getServiceConfig(serviceName)?.secrets ?? [];
  const attached = entries.filter((entry): entry is string => typeof entry === 'string');
  const longFormCount = entries.length - attached.length;
  const declared = getEffectiveSecrets();
  const available = [
    ...new Set([...(stored ?? []).map((secret) => secret.name), ...Object.keys(declared)]),
  ].sort();

  const variables: Record<string, string> = {};
  for (const name of attached) {
    const variable = Object.keys(environment).find((key) => environment[key] === mountedPath(name));
    if (variable) variables[name] = variable;
  }

  const attach = (name: string) => {
    const storedSecret = stored?.find((secret) => secret.name === name);
    const declaration = declared[name];
    if (declaration && storedSecret && declaration.file !== storedSecret.path) {
      setError(
        `The compose file already declares ${name} with a different source; change or delete that declaration in the Secrets section first.`
      );
      return;
    }
    setError(null);
    if (!declaration && storedSecret) {
      setSecrets({ ...state.pendingChanges.secretChanges, [name]: { file: storedSecret.path } });
    }
    updateService(serviceName, { secrets: [...attached, name] });
  };

  const detach = (name: string) => {
    setError(null);
    updateService(serviceName, { secrets: attached.filter((entry) => entry !== name) });
    const variable = variables[name];
    if (variable) {
      const { [variable]: _, ...rest } = environment;
      onEnvironmentChange(rest);
    }
  };

  const changeVariable = (name: string, variable: string) => {
    const next = { ...environment };
    if (variables[name]) delete next[variables[name]];
    if (variable) next[variable] = mountedPath(name);
    onEnvironmentChange(next);
  };

  return (
    <SecretsField
      attached={attached}
      longFormCount={longFormCount}
      available={available}
      variables={variables}
      error={error}
      onAttach={attach}
      onDetach={detach}
      onVariableChange={changeVariable}
      disabled={disabled}
    />
  );
};
