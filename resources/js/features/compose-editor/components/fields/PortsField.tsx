import { ComposePort } from '../../types';
import { EntryCard } from '../primitives/EntryCard';
import { AddButton, FieldSection } from '../primitives/FieldSection';
import { SelectInput, TextInput } from '../primitives/inputs';

interface PortsFieldProps {
  ports: ComposePort[];
  onChange: (ports: ComposePort[]) => void;
  disabled?: boolean;
}

const PROTOCOLS = { '': 'Default (tcp)', tcp: 'TCP', udp: 'UDP' };

export function PortsField({ ports, onChange, disabled }: PortsFieldProps) {
  return (
    <FieldSection
      title="Ports"
      empty={ports.length === 0 && 'No ports configured'}
      action={
        <AddButton
          label="Add Port"
          onClick={() =>
            onChange([...ports, { mode: '', protocol: 'tcp', target: '80', published: '80' }])
          }
          disabled={disabled}
        />
      }
    >
      {ports.map((port, index) => {
        const update = (updates: Partial<ComposePort>) =>
          onChange(
            ports.map((other, i) =>
              i === index ? { ...port, ...updates, rawValue: undefined } : other
            )
          );
        return (
          <EntryCard
            key={index}
            written={port.rawValue}
            removeLabel={`Remove port ${port.target}`}
            onRemove={() => onChange(ports.filter((_, i) => i !== index))}
            disabled={disabled}
          >
            <TextInput
              label="Host IP"
              value={port.host_ip}
              onChange={(host_ip) => update({ host_ip })}
              placeholder="0.0.0.0"
              disabled={disabled}
            />
            <TextInput
              label="Published"
              value={port.published}
              onChange={(published = '') => update({ published })}
              placeholder="8080 or ${VAR}"
              disabled={disabled}
            />
            <TextInput
              label="Target"
              value={port.target}
              onChange={(target = '') => update({ target })}
              placeholder="80 or ${VAR}"
              disabled={disabled}
            />
            <SelectInput
              label="Protocol"
              value={port.protocol}
              onChange={(protocol = '') => update({ protocol })}
              options={PROTOCOLS}
              disabled={disabled}
            />
          </EntryCard>
        );
      })}
    </FieldSection>
  );
}
