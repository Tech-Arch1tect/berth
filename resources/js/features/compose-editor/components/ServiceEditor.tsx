import { cn } from '../../../shared/utils/cn';
import { theme } from '../../../shared/theme';
import type { ServiceChanges } from '../types';
import { changedEntries } from '../utils/entryChanges';
import { useComposeEditor } from './ComposeEditorProvider';
import { ServiceSecrets } from './ServiceSecrets';
import { BuildField } from './fields/BuildField';
import { CommandField } from './fields/CommandField';
import { DependsOnField } from './fields/DependsOnField';
import { DeployField } from './fields/DeployField';
import { EnvironmentField } from './fields/EnvironmentField';
import { HealthcheckField } from './fields/HealthcheckField';
import { ImageField } from './fields/ImageField';
import { InitField } from './fields/InitField';
import { LabelsField } from './fields/LabelsField';
import { NetworksField } from './fields/NetworksField';
import { PortsField } from './fields/PortsField';
import { RestartField } from './fields/RestartField';
import { VolumeMountsField } from './fields/VolumeMountsField';

interface ServiceEditorProps {
  name: string;
  disabled: boolean;
  serverId: number;
  stackName: string;
  canManageSecrets: boolean;
}

export function ServiceEditor({
  name,
  disabled,
  serverId,
  stackName,
  canManageSecrets,
}: ServiceEditorProps) {
  const { dependencyNames, getOriginalService, getServiceConfig, getResources, updateService } =
    useComposeEditor();
  const original = getOriginalService(name);
  const config = getServiceConfig(name) ?? {};
  const update = (changes: ServiceChanges) => updateService(name, changes);

  const environment = config.environment ?? {};
  const setEnvironment = (next: Record<string, string>) =>
    update({ environment: changedEntries(original?.environment, next) });

  return (
    <div className="space-y-4">
      <h3 className={cn('text-lg font-semibold', theme.text.strong)}>{name}</h3>

      <div className="grid grid-cols-1 gap-6">
        <ImageField
          image={config.image}
          onChange={(image) => update({ image })}
          disabled={disabled}
        />
        <RestartField
          restart={config.restart}
          onChange={(restart) => update({ restart })}
          disabled={disabled}
        />
        <InitField
          init={config.init === true}
          onChange={(init) => update({ init })}
          disabled={disabled}
        />
        <PortsField
          ports={config.ports ?? []}
          onChange={(ports) => update({ ports })}
          disabled={disabled}
        />
        <VolumeMountsField
          volumes={config.volumes ?? []}
          availableVolumes={Object.keys(getResources('volumes'))}
          onChange={(volumes) => update({ volumes })}
          disabled={disabled}
        />
        <EnvironmentField environment={environment} onChange={setEnvironment} disabled={disabled} />
        {canManageSecrets && (
          <ServiceSecrets
            serverId={serverId}
            stackName={stackName}
            serviceName={name}
            environment={environment}
            onEnvironmentChange={setEnvironment}
            disabled={disabled}
          />
        )}
        <LabelsField
          labels={config.labels ?? {}}
          onChange={(labels) => update({ labels: changedEntries(original?.labels, labels) })}
          disabled={disabled}
        />
        <NetworksField
          networks={config.networks ?? {}}
          availableNetworks={Object.keys(getResources('networks'))}
          onChange={(networks) => update({ networks })}
          disabled={disabled}
        />
        <HealthcheckField
          healthcheck={config.healthcheck ?? null}
          onChange={(healthcheck) => update({ healthcheck: healthcheck ?? {} })}
          disabled={disabled}
        />
        <DependsOnField
          dependsOn={config.depends_on ?? {}}
          availableServices={dependencyNames}
          currentService={name}
          onChange={(depends_on) => update({ depends_on })}
          disabled={disabled}
        />
        <CommandField
          label="Command"
          values={config.command ?? null}
          onChange={(values) => update({ command: { values: values ?? [] } })}
          disabled={disabled}
          placeholder="e.g., npm start"
        />
        <CommandField
          label="Entrypoint"
          values={config.entrypoint ?? null}
          onChange={(values) => update({ entrypoint: { values: values ?? [] } })}
          disabled={disabled}
          placeholder="e.g., /docker-entrypoint.sh"
        />
        <DeployField
          deploy={config.deploy ?? null}
          onChange={(deploy) => update({ deploy: deploy ?? {} })}
          disabled={disabled}
        />
        <BuildField
          build={config.build ?? null}
          onChange={(build) => update({ build: build ?? { context: original?.build?.context } })}
          disabled={disabled}
        />
      </div>
    </div>
  );
}
