import type { ReactNode } from 'react';
import { CheckboxField } from '../../../../shared/components/TextField';
import { cn } from '../../../../shared/utils/cn';
import { theme } from '../../../../shared/theme';
import type { InlineConfig, NetworkConfig, VolumeConfig } from '../../types';
import { fieldsOf, removeAt, replaceAt } from '../../utils/fields';
import { EntryCard } from '../primitives/EntryCard';
import { AddButton, FieldSection } from '../primitives/FieldSection';
import { KeyValueList } from '../primitives/KeyValueList';
import { SelectInput, TextInput } from '../primitives/inputs';

interface FieldsProps<T> {
  name: string;
  config: T;
  onChange: (config: T) => void;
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

const settingsOf = <T extends object>({ config, onChange }: FieldsProps<T>) =>
  fieldsOf(config, (changes) => onChange({ ...config, ...changes }));

function ExternalName(props: FieldsProps<{ name?: string }>) {
  return (
    <TextInput
      label="External Name (optional)"
      {...settingsOf(props)('name')}
      hint="Only needed when its real name differs from the name above"
      placeholder={props.name}
      mono
    />
  );
}

interface DriverFieldsProps extends FieldsProps<VolumeConfig> {
  noun: string;
  drivers: Record<string, string>;
  optionsHint?: string;
  children?: ReactNode;
}

function DriverFields({ noun, drivers, optionsHint, children, ...props }: DriverFieldsProps) {
  const { config, onChange } = props;
  const field = settingsOf(props);
  return (
    <>
      <CheckboxField
        label={`External ${noun}`}
        value={config.external ?? false}
        onChange={(external) =>
          onChange(external ? { external, name: config.name } : { name: config.name })
        }
      />
      {config.external ? (
        <ExternalName {...props} />
      ) : (
        <>
          <SelectInput label="Driver" {...field('driver')} options={drivers} />
          <KeyValueList
            title="Driver Options"
            {...field('driver_opts')}
            empty="No driver options"
            hint={optionsHint}
            nested
          />
          {children}
          <KeyValueList title="Labels" {...field('labels')} empty="No labels" nested />
        </>
      )}
    </>
  );
}

export function VolumeFields(props: FieldsProps<VolumeConfig>) {
  return (
    <DriverFields
      {...props}
      noun="volume"
      drivers={VOLUME_DRIVERS}
      optionsHint={
        props.config.driver === 'nfs'
          ? 'Common NFS options: type=nfs, o=addr=server,rw, device=:/path/to/share'
          : undefined
      }
    />
  );
}

export function NetworkFields(props: FieldsProps<NetworkConfig>) {
  const { config, onChange } = props;
  const subnets = config.ipam?.config ?? [];
  const setSubnets = (next: typeof subnets) =>
    onChange({
      ...config,
      ipam: { ...config.ipam, config: next.length > 0 ? next : undefined },
    });

  return (
    <DriverFields {...props} noun="network" drivers={NETWORK_DRIVERS}>
      <FieldSection
        title="IPAM Configuration"
        nested
        empty={subnets.length === 0 && 'No IPAM configuration'}
        action={<AddButton label="Add Subnet" onClick={() => setSubnets([...subnets, {}])} />}
      >
        {subnets.map((subnet, index) => {
          const field = fieldsOf(subnet, (changes) =>
            setSubnets(replaceAt(subnets, index, { ...subnet, ...changes }))
          );
          return (
            <EntryCard
              key={index}
              removeLabel={`Remove subnet ${subnet.subnet ?? index + 1}`}
              onRemove={() => setSubnets(removeAt(subnets, index))}
            >
              <TextInput label="Subnet" {...field('subnet')} placeholder="172.28.0.0/16" mono />
              <TextInput label="Gateway" {...field('gateway')} placeholder="172.28.0.1" mono />
              <TextInput label="IP Range" {...field('ip_range')} placeholder="172.28.5.0/24" mono />
            </EntryCard>
          );
        })}
      </FieldSection>
    </DriverFields>
  );
}

const sourceOf = (config: InlineConfig) =>
  config.external ? 'external' : config.environment !== undefined ? 'environment' : 'file';

export function SourceFields({ noun, ...props }: FieldsProps<InlineConfig> & { noun: string }) {
  const { config, onChange } = props;
  const field = settingsOf(props);
  const source = sourceOf(config);
  if (config.content !== undefined) {
    return (
      <p className={cn('text-sm', theme.text.muted)}>
        This {noun} is written in the compose file itself. Edit the file directly to change it.
      </p>
    );
  }

  return (
    <>
      <SelectInput
        label="Source Type"
        value={source}
        onChange={(next = 'file') =>
          onChange(next === 'external' ? { external: true } : { [next]: '' })
        }
        options={SOURCES}
      />
      {source === 'file' && (
        <TextInput
          label="File Path"
          {...field('file', '')}
          hint="Path relative to the compose file location"
          placeholder={`./my_${noun}.txt`}
          mono
        />
      )}
      {source === 'environment' && (
        <TextInput
          label="Environment Variable Name"
          {...field('environment', '')}
          hint={`The ${noun} value will be read from this environment variable`}
          placeholder="MY_SECRET_VAR"
          mono
        />
      )}
      {source === 'external' && <ExternalName {...props} />}
    </>
  );
}
