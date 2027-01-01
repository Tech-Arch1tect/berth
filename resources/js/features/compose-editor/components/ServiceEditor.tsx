import { CheckboxField } from '../../../shared/components/TextField';
import { cn } from '../../../shared/utils/cn';
import { theme } from '../../../shared/theme';
import type { ComposeServiceConfig } from '../types';
import { changedEntries } from '../utils/entryChanges';
import { fieldsOf } from '../utils/fields';
import { useComposeEditor } from './ComposeEditorProvider';
import { ServiceSecrets } from './ServiceSecrets';
import { BuildField } from './fields/BuildField';
import { CommandField } from './fields/CommandField';
import { DependsOnField } from './fields/DependsOnField';
import { DeployField } from './fields/DeployField';
import { HealthcheckField } from './fields/HealthcheckField';
import { NetworksField } from './fields/NetworksField';
import { PortsField } from './fields/PortsField';
import { VolumeMountsField } from './fields/VolumeMountsField';
import { EnvironmentField, ImageField, RestartField } from './fields/basicFields';
import { KeyValueList } from './primitives/KeyValueList';

interface ServiceEditorProps {
  name: string;
  serverId: number;
  stackName: string;
  canManageSecrets: boolean;
}

type PlainSettings = Omit<ComposeServiceConfig, 'command' | 'entrypoint' | 'secrets'>;

export function ServiceEditor({ name, canManageSecrets, ...stack }: ServiceEditorProps) {
  const { dependencyNames, getOriginalService, getServiceConfig, getResources, updateService } =
    useComposeEditor();
  const original = getOriginalService(name);
  const config = getServiceConfig(name) ?? {};
  const field = fieldsOf<PlainSettings>(config, (changes) => updateService(name, changes));
  const command = (key: 'command' | 'entrypoint') => ({
    value: config[key],
    onChange: (values: string[] = []) => updateService(name, { [key]: { values } }),
  });
  const textMap = (key: 'environment' | 'labels') => ({
    value: config[key],
    onChange: (next: Record<string, string> = {}) =>
      updateService(name, { [key]: changedEntries(original?.[key], next) }),
  });

  const environment = textMap('environment');
  const notOffered = [
    ...(config.notOffered ?? []),
    ...(!canManageSecrets && config.secrets ? ['secrets'] : []),
  ].sort();

  return (
    <div className="space-y-4">
      <h3 className={cn('text-lg font-semibold', theme.text.strong)}>{name}</h3>
      {notOffered.length > 0 && (
        <p className={cn('text-sm', theme.text.muted)}>
          Also set in the file, and kept when you save:{' '}
          <span className="break-words font-mono">{notOffered.join(', ')}</span>
        </p>
      )}

      <div className="grid grid-cols-1 gap-6">
        <ImageField {...field('image', '')} />
        <RestartField {...field('restart', '')} />
        <CheckboxField
          label="Run an init process"
          value={config.init === true}
          onChange={field('init').onChange}
          hint="Starts the container with a small init process as PID 1 that forwards signals and reaps zombie processes (init: true)."
        />
        <PortsField {...field('ports')} />
        <VolumeMountsField {...field('volumes')} available={Object.keys(getResources('volumes'))} />
        <EnvironmentField {...environment} />
        {canManageSecrets && (
          <ServiceSecrets
            {...stack}
            serviceName={name}
            environment={environment.value ?? {}}
            onEnvironmentChange={environment.onChange}
          />
        )}
        <KeyValueList title="Labels" {...textMap('labels')} empty="No labels defined" />
        <NetworksField {...field('networks')} available={Object.keys(getResources('networks'))} />
        <HealthcheckField {...field('healthcheck', {})} />
        <DependsOnField
          {...field('depends_on')}
          services={dependencyNames.filter((other) => other !== name)}
        />
        <CommandField label="Command" {...command('command')} placeholder="e.g., npm start" />
        <CommandField
          label="Entrypoint"
          {...command('entrypoint')}
          placeholder="e.g., /docker-entrypoint.sh"
        />
        <DeployField {...field('deploy', {})} />
        <BuildField {...field('build', { context: original?.build?.context })} />
      </div>
    </div>
  );
}
