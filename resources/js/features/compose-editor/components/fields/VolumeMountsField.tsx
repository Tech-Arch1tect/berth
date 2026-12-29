import { useId } from 'react';
import { ComposeVolumeMount } from '../../types';
import { EntryCard } from '../primitives/EntryCard';
import { AddButton, FieldSection } from '../primitives/FieldSection';
import { SelectInput, TextInput } from '../primitives/inputs';

interface VolumeMountsFieldProps {
  volumes: ComposeVolumeMount[];
  availableVolumes: string[];
  onChange: (volumes: ComposeVolumeMount[]) => void;
  disabled?: boolean;
}

const VOLUME_TYPES = { bind: 'Bind Mount', volume: 'Named Volume', tmpfs: 'Tmpfs' };
const ACCESS = { rw: 'Read/Write', ro: 'Read Only' };

export function VolumeMountsField({
  volumes,
  availableVolumes,
  onChange,
  disabled,
}: VolumeMountsFieldProps) {
  const suggestionsId = useId();

  return (
    <FieldSection
      title="Volumes"
      empty={volumes.length === 0 && 'No volumes configured'}
      action={
        <AddButton
          label="Add Volume"
          onClick={() => onChange([...volumes, { type: 'bind', source: '', target: '' }])}
          disabled={disabled}
        />
      }
    >
      <datalist id={suggestionsId}>
        {availableVolumes.map((name) => (
          <option key={name} value={name} />
        ))}
      </datalist>
      {volumes.map((volume, index) => {
        const update = (updates: Partial<ComposeVolumeMount>) =>
          onChange(
            volumes.map((other, i) =>
              i === index ? { ...volume, ...updates, rawValue: undefined } : other
            )
          );
        return (
          <EntryCard
            key={index}
            written={volume.rawValue}
            removeLabel={`Remove volume ${volume.target}`}
            onRemove={() => onChange(volumes.filter((_, i) => i !== index))}
            disabled={disabled}
          >
            <SelectInput
              label="Type"
              value={volume.type}
              onChange={(type = 'bind') =>
                update({ type, ...(type === 'tmpfs' && { source: '' }) })
              }
              options={VOLUME_TYPES}
              disabled={disabled}
            />
            {volume.type !== 'tmpfs' && (
              <TextInput
                label="Source"
                value={volume.source}
                onChange={(source = '') => update({ source })}
                list={volume.type === 'volume' ? suggestionsId : undefined}
                placeholder={volume.type === 'bind' ? './data or ${VAR}' : 'volume-name or ${VAR}'}
                disabled={disabled}
              />
            )}
            <TextInput
              label="Target"
              value={volume.target}
              onChange={(target = '') => update({ target })}
              placeholder="/app/data"
              disabled={disabled}
            />
            <SelectInput
              label="Access"
              value={volume.read_only ? 'ro' : 'rw'}
              onChange={(access) => update({ read_only: access === 'ro' })}
              options={ACCESS}
              disabled={disabled}
            />
          </EntryCard>
        );
      })}
    </FieldSection>
  );
}
