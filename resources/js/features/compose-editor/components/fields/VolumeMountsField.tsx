import { useId } from 'react';
import type { ComposeVolumeMount } from '../../types';
import { fieldsOf, removeAt, replaceAt, type FieldProps } from '../../utils/fields';
import { EntryCard } from '../primitives/EntryCard';
import { AddButton, FieldSection } from '../primitives/FieldSection';
import { SelectInput, TextInput } from '../primitives/inputs';

interface VolumeMountsFieldProps extends FieldProps<ComposeVolumeMount[]> {
  available: string[];
}

const VOLUME_TYPES = { bind: 'Bind Mount', volume: 'Named Volume', tmpfs: 'Tmpfs' };
const ACCESS = { rw: 'Read/Write', ro: 'Read Only' };

export function VolumeMountsField({ value, onChange, available }: VolumeMountsFieldProps) {
  const suggestionsId = useId();
  const volumes = value ?? [];

  return (
    <FieldSection
      title="Volumes"
      empty={volumes.length === 0 && 'No volumes configured'}
      action={
        <AddButton
          label="Add Volume"
          onClick={() => onChange([...volumes, { type: 'bind', source: '', target: '' }])}
        />
      }
    >
      <datalist id={suggestionsId}>
        {available.map((name) => (
          <option key={name} value={name} />
        ))}
      </datalist>
      {volumes.map((volume, index) => {
        const update = (changes: Partial<ComposeVolumeMount>) =>
          onChange(replaceAt(volumes, index, { ...volume, ...changes, rawValue: undefined }));
        const field = fieldsOf(volume, update);
        return (
          <EntryCard
            key={index}
            written={volume.rawValue}
            removeLabel={`Remove volume ${volume.target}`}
            onRemove={() => onChange(removeAt(volumes, index))}
          >
            <SelectInput
              label="Type"
              value={volume.type}
              onChange={(type = 'bind') =>
                update({ type, ...(type === 'tmpfs' && { source: '' }) })
              }
              options={VOLUME_TYPES}
            />
            {volume.type !== 'tmpfs' && (
              <TextInput
                label="Source"
                {...field('source', '')}
                list={volume.type === 'volume' ? suggestionsId : undefined}
                placeholder={volume.type === 'bind' ? './data or ${VAR}' : 'volume-name or ${VAR}'}
              />
            )}
            <TextInput label="Target" {...field('target', '')} placeholder="/app/data" />
            <SelectInput
              label="Access"
              value={volume.read_only ? 'ro' : 'rw'}
              onChange={(access) => update({ read_only: access === 'ro' })}
              options={ACCESS}
            />
          </EntryCard>
        );
      })}
    </FieldSection>
  );
}
