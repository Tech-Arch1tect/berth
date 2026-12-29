import { cn } from '../../../../shared/utils/cn';
import { theme } from '../../../../shared/theme';
import { DependsOnChange } from '../../types';
import { AddSelect, FieldSection, RemoveButton } from '../primitives/FieldSection';
import { SelectInput } from '../primitives/inputs';

interface DependsOnFieldProps {
  dependsOn: Record<string, DependsOnChange>;
  availableServices: string[];
  currentService: string;
  onChange: (dependsOn: Record<string, DependsOnChange>) => void;
  disabled?: boolean;
}

const CONDITIONS = {
  service_started: 'Service Started',
  service_healthy: 'Service Healthy',
  service_completed_successfully: 'Service Completed Successfully',
};

export function DependsOnField({
  dependsOn,
  availableServices,
  currentService,
  onChange,
  disabled,
}: DependsOnFieldProps) {
  const names = Object.keys(dependsOn).sort();

  return (
    <FieldSection
      title="Dependencies"
      empty={names.length === 0 && 'No dependencies configured'}
      action={
        <AddSelect
          label="Add dependency"
          options={availableServices.filter((name) => name !== currentService && !dependsOn[name])}
          onAdd={(name) => onChange({ ...dependsOn, [name]: { condition: 'service_started' } })}
          disabled={disabled}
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
              onChange={(condition) =>
                onChange({ ...dependsOn, [name]: { ...dependsOn[name], condition } })
              }
              options={CONDITIONS}
              disabled={disabled}
            />
          </div>
          <RemoveButton
            label={`Remove dependency on ${name}`}
            onClick={() => {
              const { [name]: _, ...rest } = dependsOn;
              onChange(rest);
            }}
            disabled={disabled}
          />
        </div>
      ))}
    </FieldSection>
  );
}
