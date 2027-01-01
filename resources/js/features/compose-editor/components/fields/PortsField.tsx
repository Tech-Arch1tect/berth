import type { ComposePort } from '../../types';
import { fieldsOf, removeAt, replaceAt, type FieldProps } from '../../utils/fields';
import { EntryCard } from '../primitives/EntryCard';
import { AddButton, FieldSection } from '../primitives/FieldSection';
import { SelectInput, TextInput } from '../primitives/inputs';

const PROTOCOLS = { '': 'Default (tcp)', tcp: 'TCP', udp: 'UDP' };

export function PortsField({ value, onChange }: FieldProps<ComposePort[]>) {
  const ports = value ?? [];
  return (
    <FieldSection
      title="Ports"
      empty={ports.length === 0 && 'No ports configured'}
      action={
        <AddButton
          label="Add Port"
          onClick={() => onChange([...ports, { protocol: 'tcp', target: '80', published: '80' }])}
        />
      }
    >
      {ports.map((port, index) => {
        const field = fieldsOf(port, (changes) =>
          onChange(replaceAt(ports, index, { ...port, ...changes, rawValue: undefined }))
        );
        return (
          <EntryCard
            key={index}
            written={port.rawValue}
            removeLabel={`Remove port ${port.target}`}
            onRemove={() => onChange(removeAt(ports, index))}
          >
            <TextInput label="Host IP" {...field('host_ip')} placeholder="0.0.0.0" />
            <TextInput label="Published" {...field('published', '')} placeholder="8080 or ${VAR}" />
            <TextInput label="Target" {...field('target', '')} placeholder="80 or ${VAR}" />
            <SelectInput label="Protocol" {...field('protocol', '')} options={PROTOCOLS} />
          </EntryCard>
        );
      })}
    </FieldSection>
  );
}
