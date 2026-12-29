import type { ReactNode } from 'react';
import { CheckboxField } from '../../../../shared/components/TextField';
import { cn } from '../../../../shared/utils/cn';
import { theme } from '../../../../shared/theme';
import type { ComposeConfigConfig, ComposeNetworkConfig, ComposeVolumeConfig } from '../../types';
import { EntryCard } from '../primitives/EntryCard';
import { AddButton, FieldSection } from '../primitives/FieldSection';
import { KeyValueList } from '../primitives/KeyValueList';
import { SelectInput, TextInput } from '../primitives/inputs';

interface FieldsProps<T> {
  name: string;
  config: T;
  onChange: (config: T) => void;
  disabled: boolean;
}

const NETWORK_DRIVERS = {
  '': 'Default',
  bridge: 'Bridge',
  overlay: 'Overlay',
  macvlan: 'Macvlan',
  ipvlan: 'IPvlan',
  host: 'Host',
  none: 'None',
};
const VOLUME_DRIVERS = { '': 'Default (local)', local: 'Local', nfs: 'NFS', cifs: 'CIFS' };
const SOURCES = { file: 'File', environment: 'Environment Variable', external: 'External' };

function ExternalName({
  name,
  config,
  onChange,
  disabled,
}: FieldsProps<{ name?: string; external?: boolean }>) {
  return (
    <TextInput
      label="External Name (optional)"
      value={config.name}
      onChange={(externalName) => onChange({ ...config, name: externalName })}
      hint="Only needed when its real name differs from the name above"
      placeholder={name}
      mono
      disabled={disabled}
    />
  );
}

function DriverFields({
  noun,
  drivers,
  optionsHint,
  children,
  ...fields
}: FieldsProps<ComposeVolumeConfig> & {
  noun: string;
  drivers: Record<string, string>;
  optionsHint?: string;
  children?: ReactNode;
}) {
  const { config, onChange, disabled } = fields;
  return (
    <>
      <CheckboxField
        label={`External ${noun}`}
        value={config.external ?? false}
        onChange={(external) =>
          onChange(external ? { external, name: config.name } : { name: config.name })
        }
        disabled={disabled}
      />
      {config.external ? (
        <ExternalName {...fields} />
      ) : (
        <>
          <SelectInput
            label="Driver"
            value={config.driver}
            onChange={(driver) => onChange({ ...config, driver })}
            options={drivers}
            disabled={disabled}
          />
          <KeyValueList
            title="Driver Options"
            values={config.driver_opts}
            onChange={(driver_opts) => onChange({ ...config, driver_opts })}
            empty="No driver options"
            hint={optionsHint}
            nested
            disabled={disabled}
          />
          {children}
          <KeyValueList
            title="Labels"
            values={config.labels}
            onChange={(labels) => onChange({ ...config, labels })}
            empty="No labels"
            nested
            disabled={disabled}
          />
        </>
      )}
    </>
  );
}

export function VolumeFields(fields: FieldsProps<ComposeVolumeConfig>) {
  return (
    <DriverFields
      {...fields}
      noun="volume"
      drivers={VOLUME_DRIVERS}
      optionsHint={
        fields.config.driver === 'nfs'
          ? 'Common NFS options: type=nfs, o=addr=server,rw, device=:/path/to/share'
          : undefined
      }
    />
  );
}

export function NetworkFields(fields: FieldsProps<ComposeNetworkConfig>) {
  const { config, onChange, disabled } = fields;
  const subnets = config.ipam?.config ?? [];
  const setSubnets = (next: typeof subnets) =>
    onChange({
      ...config,
      ipam: { ...config.ipam, config: next.length > 0 ? next : undefined },
    });

  return (
    <DriverFields {...fields} noun="network" drivers={NETWORK_DRIVERS}>
      <FieldSection
        title="IPAM Configuration"
        nested
        empty={subnets.length === 0 && 'No IPAM configuration'}
        action={
          <AddButton
            label="Add Subnet"
            onClick={() => setSubnets([...subnets, {}])}
            disabled={disabled}
          />
        }
      >
        {subnets.map((subnet, index) => {
          const update = (updates: typeof subnet) =>
            setSubnets(
              subnets.map((other, i) => (i === index ? { ...subnet, ...updates } : other))
            );
          return (
            <EntryCard
              key={index}
              removeLabel={`Remove subnet ${subnet.subnet ?? index + 1}`}
              onRemove={() => setSubnets(subnets.filter((_, i) => i !== index))}
              disabled={disabled}
            >
              <TextInput
                label="Subnet"
                value={subnet.subnet}
                onChange={(value) => update({ subnet: value })}
                placeholder="172.28.0.0/16"
                mono
                disabled={disabled}
              />
              <TextInput
                label="Gateway"
                value={subnet.gateway}
                onChange={(gateway) => update({ gateway })}
                placeholder="172.28.0.1"
                mono
                disabled={disabled}
              />
              <TextInput
                label="IP Range"
                value={subnet.ip_range}
                onChange={(ip_range) => update({ ip_range })}
                placeholder="172.28.5.0/24"
                mono
                disabled={disabled}
              />
            </EntryCard>
          );
        })}
      </FieldSection>
    </DriverFields>
  );
}

export function SourceFields({
  noun,
  ...fields
}: FieldsProps<ComposeConfigConfig> & { noun: string }) {
  const { config, onChange, disabled } = fields;
  if (config.content !== undefined) {
    return (
      <p className={cn('text-sm', theme.text.muted)}>
        This {noun} is written in the compose file itself. Edit the file directly to change it.
      </p>
    );
  }
  const source = config.external
    ? 'external'
    : config.environment !== undefined
      ? 'environment'
      : 'file';

  return (
    <>
      <SelectInput
        label="Source Type"
        value={source}
        onChange={(next) =>
          onChange(
            next === 'external'
              ? { external: true }
              : next === 'environment'
                ? { environment: '' }
                : { file: '' }
          )
        }
        options={SOURCES}
        disabled={disabled}
      />
      {source === 'file' && (
        <TextInput
          label="File Path"
          value={config.file}
          onChange={(file = '') => onChange({ ...config, file })}
          hint="Path relative to the compose file location"
          placeholder={`./my_${noun}.txt`}
          mono
          disabled={disabled}
        />
      )}
      {source === 'environment' && (
        <TextInput
          label="Environment Variable Name"
          value={config.environment}
          onChange={(environment = '') => onChange({ ...config, environment })}
          hint={`The ${noun} value will be read from this environment variable`}
          placeholder="MY_SECRET_VAR"
          mono
          disabled={disabled}
        />
      )}
      {source === 'external' && <ExternalName {...fields} />}
    </>
  );
}
