import { cn } from '../../../../shared/utils/cn';
import { theme } from '../../../../shared/theme';
import type { DependsOnConfig } from '../../types';
import { without, type FieldProps } from '../../utils/fields';
import { AddSelect, FieldSection, RemoveButton } from '../primitives/FieldSection';
import { SelectInput } from '../primitives/inputs';

interface DependsOnFieldProps extends FieldProps<Record<string, DependsOnConfig>> {
  services: string[];
}

const CONDITIONS = {
  service_started: 'Service Started',
  service_healthy: 'Service Healthy',
  service_completed_successfully: 'Service Completed Successfully',
};

export function DependsOnField({ value, onChange, services }: DependsOnFieldProps) {
  const dependsOn = value ?? {};
  const names = Object.keys(dependsOn).sort();
  const set = (name: string, condition = 'service_started') =>
    onChange({ ...dependsOn, [name]: { ...dependsOn[name], condition } });

  return (
    <FieldSection
      title="Dependencies"
      empty={names.length === 0 && 'No dependencies configured'}
      action={
        <AddSelect
          label="Add dependency"
          options={services.filter((name) => !dependsOn[name])}
          onAdd={set}
        />
      }
    >
      {names.map((name) => (
        <div key={name} className={cn('flex items-end gap-3 rounded-lg p-3', theme.surface.subtle)}>
          <div className="min-w-0 flex-1">
            <SelectInput
              label={name}
              labelClassName={cn('mb-1 block font-mono text-sm', theme.text.standard)}
              value={dependsOn[name].condition ?? 'service_started'}
              onChange={(condition) => set(name, condition)}
              options={CONDITIONS}
            />
          </div>
          <RemoveButton
            label={`Remove dependency on ${name}`}
            onClick={() => onChange(without(dependsOn, name))}
          />
        </div>
      ))}
    </FieldSection>
  );
}
