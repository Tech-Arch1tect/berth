import { useState } from 'react';
import { cn } from '../../../../shared/utils/cn';
import { theme } from '../../../../shared/theme';
import type { ServiceNetworkConfig } from '../../types';
import { fieldsOf, without, type FieldProps } from '../../utils/fields';
import { AddSelect, Disclosure, FieldSection, RemoveButton } from '../primitives/FieldSection';
import { StringList } from '../primitives/StringList';
import { TextInput } from '../primitives/inputs';

interface NetworksFieldProps extends FieldProps<Record<string, ServiceNetworkConfig | null>> {
  available: string[];
}

export function NetworksField({ value, onChange, available }: NetworksFieldProps) {
  const [justConnected, setJustConnected] = useState<string | null>(null);
  const networks = value ?? {};
  const connected = Object.keys(networks);

  return (
    <FieldSection
      title="Networks"
      empty={
        connected.length === 0 &&
        (available.length === 0
          ? 'No networks defined. Create networks in the Networks tab first.'
          : 'Not connected to any networks. Use the dropdown above to connect.')
      }
      action={
        <AddSelect
          label="Connect network"
          options={available.filter((name) => !connected.includes(name))}
          onAdd={(name) => {
            onChange({ ...networks, [name]: {} });
            setJustConnected(name);
          }}
        />
      }
    >
      {connected.map((name) => {
        const config = networks[name];
        const aliases = config?.aliases?.length ?? 0;
        const field = fieldsOf(config, (changes) =>
          onChange({ ...networks, [name]: { ...config, ...changes } })
        );
        return (
          <Disclosure
            key={name}
            defaultOpen={name === justConnected}
            title={
              <>
                <span className="font-mono">{name}</span>
                {aliases > 0 && (
                  <span className={cn('text-xs', theme.text.subtle)}>
                    {aliases} {aliases === 1 ? 'alias' : 'aliases'}
                  </span>
                )}
              </>
            }
            action={
              <RemoveButton
                label={`Disconnect ${name}`}
                onClick={() => onChange(without(networks, name))}
              />
            }
          >
            <StringList
              title="Aliases"
              {...field('aliases')}
              empty="No aliases. Service is accessible by its name."
              placeholder="alias"
              nested
            />
            <TextInput
              label="IPv4 Address (optional)"
              {...field('ipv4_address')}
              hint="Requires network with IPAM subnet configuration"
              placeholder="e.g., 172.20.0.10"
              mono
            />
            <TextInput
              label="IPv6 Address (optional)"
              {...field('ipv6_address')}
              placeholder="e.g., 2001:db8::10"
              mono
            />
          </Disclosure>
        );
      })}
    </FieldSection>
  );
}
