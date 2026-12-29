import { useState } from 'react';
import { cn } from '../../../../shared/utils/cn';
import { theme } from '../../../../shared/theme';
import { ServiceNetworkConfig } from '../../types';
import { AddSelect, Disclosure, FieldSection, RemoveButton } from '../primitives/FieldSection';
import { StringList } from '../primitives/StringList';
import { TextInput } from '../primitives/inputs';

interface NetworksFieldProps {
  networks: Record<string, ServiceNetworkConfig | null>;
  availableNetworks: string[];
  onChange: (networks: Record<string, ServiceNetworkConfig | null>) => void;
  disabled?: boolean;
}

export function NetworksField({
  networks,
  availableNetworks,
  onChange,
  disabled,
}: NetworksFieldProps) {
  const [justConnected, setJustConnected] = useState<string | null>(null);
  const connected = Object.keys(networks);

  return (
    <FieldSection
      title="Networks"
      empty={
        connected.length === 0 &&
        (availableNetworks.length === 0
          ? 'No networks defined. Create networks in the Networks tab first.'
          : 'Not connected to any networks. Use the dropdown above to connect.')
      }
      action={
        <AddSelect
          label="Connect network"
          options={availableNetworks.filter((name) => !connected.includes(name))}
          onAdd={(name) => {
            onChange({ ...networks, [name]: {} });
            setJustConnected(name);
          }}
          disabled={disabled}
        />
      }
    >
      {connected.map((name) => {
        const config = networks[name] ?? {};
        const aliases = config.aliases?.length ?? 0;
        const update = (updates: ServiceNetworkConfig) =>
          onChange({ ...networks, [name]: { ...config, ...updates } });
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
                onClick={() => {
                  const { [name]: _, ...rest } = networks;
                  onChange(rest);
                }}
                disabled={disabled}
              />
            }
          >
            <StringList
              title="Aliases"
              values={config.aliases}
              onChange={(next) => update({ aliases: next.length > 0 ? next : undefined })}
              empty="No aliases. Service is accessible by its name."
              placeholder="alias"
              nested
              disabled={disabled}
            />
            <TextInput
              label="IPv4 Address (optional)"
              value={config.ipv4_address}
              onChange={(ipv4_address) => update({ ipv4_address })}
              hint="Requires network with IPAM subnet configuration"
              placeholder="e.g., 172.20.0.10"
              mono
              disabled={disabled}
            />
            <TextInput
              label="IPv6 Address (optional)"
              value={config.ipv6_address}
              onChange={(ipv6_address) => update({ ipv6_address })}
              placeholder="e.g., 2001:db8::10"
              mono
              disabled={disabled}
            />
          </Disclosure>
        );
      })}
    </FieldSection>
  );
}
