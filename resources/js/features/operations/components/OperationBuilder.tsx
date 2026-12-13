import React from 'react';
import {
  commandOptionCatalog,
  draftValue,
  optionValueIsValid,
  type CommandOptionSpec,
  type ComposeCommand,
  type OperationDraft,
} from '../utils/operationOptions';
import { theme } from '../../../shared/theme';
import { cn } from '../../../shared/utils/cn';

interface OperationBuilderProps {
  value: OperationDraft;
  onChange: (draft: OperationDraft) => void;
  disabled?: boolean;
  className?: string;
  services?: Array<{ name: string; service_name?: string }>;
  excludedFlags?: string[];
  idPrefix?: string;
}

const commandDescriptions: Record<ComposeCommand, string> = {
  up: 'Create and start containers',
  down: 'Stop and remove containers, networks',
  start: 'Start existing stopped containers',
  stop: 'Stop running containers',
  restart: 'Restart containers',
  pull: 'Pull service images from registry',
};

const invalidValueHint = (spec: CommandOptionSpec) => {
  if (spec.value.kind === 'scale') {
    return 'Use the form service=2';
  }
  if (spec.value.kind === 'number') {
    return spec.value.max
      ? `Enter a whole number between ${spec.value.min} and ${spec.value.max}`
      : `Enter a whole number of at least ${spec.value.min}`;
  }
  return 'Enter a value';
};

export const OperationBuilder: React.FC<OperationBuilderProps> = ({
  value,
  onChange,
  disabled = false,
  className = '',
  services = [],
  excludedFlags = [],
  idPrefix = 'option-value',
}) => {
  const { command, flags, services: selectedServices } = value;
  const optionValueId = (flag: string) => `${idPrefix}-${command}-${flag}`;

  const toggle = (items: string[], item: string) =>
    items.includes(item) ? items.filter((candidate) => candidate !== item) : [...items, item];

  const setValue = (flag: string, optionValue: string) =>
    onChange({ ...value, values: { ...value.values, [flag]: optionValue } });

  const availableOptions = commandOptionCatalog[command].filter(
    (spec) => !excludedFlags.includes(spec.flag)
  );

  const selectedValueSpecs = availableOptions.filter(
    (spec) => spec.value.kind !== 'none' && flags.includes(spec.flag)
  );

  return (
    <div className={cn('space-y-6', className)}>
      <div>
        <label className={cn(theme.forms.label, 'mb-2')}>Command</label>
        <div className="grid grid-cols-2 gap-2 md:grid-cols-3">
          {(Object.keys(commandDescriptions) as ComposeCommand[]).map((cmd) => (
            <button
              key={cmd}
              onClick={() => cmd !== command && onChange({ ...value, command: cmd, flags: [] })}
              aria-pressed={command === cmd}
              disabled={disabled}
              className={cn(
                theme.selectable.tileBase,
                command === cmd ? theme.selectable.tileActive : theme.selectable.tileInactive,
                disabled && theme.selectable.tileDisabled
              )}
              type="button"
            >
              <div className="font-medium text-sm">{cmd}</div>
              <div className="text-xs opacity-70 mt-1">{commandDescriptions[cmd]}</div>
            </button>
          ))}
        </div>
      </div>

      {availableOptions.length > 0 && (
        <div>
          <label className={cn(theme.forms.label, 'mb-2')}>Options</label>
          <div className="grid grid-cols-2 gap-2 md:grid-cols-3">
            {availableOptions.map((spec) => {
              const isSelected = flags.includes(spec.flag);

              return (
                <button
                  key={spec.flag}
                  type="button"
                  title={spec.description}
                  aria-label={`${spec.flag}: ${spec.description}`}
                  aria-pressed={isSelected}
                  onClick={() => onChange({ ...value, flags: toggle(flags, spec.flag) })}
                  disabled={disabled}
                  className={cn(
                    theme.selectable.tileBase,
                    isSelected ? theme.selectable.tileActive : theme.selectable.tileInactive,
                    disabled ? theme.selectable.tileDisabled : 'cursor-pointer'
                  )}
                >
                  <span className="font-mono text-xs font-medium leading-snug break-words">
                    {spec.flag}
                  </span>
                </button>
              );
            })}
          </div>

          {selectedValueSpecs.length > 0 && (
            <div className="mt-3 space-y-2">
              {selectedValueSpecs.map((spec) => {
                const optionValue = draftValue(value, spec);
                const invalid = !optionValueIsValid(spec, optionValue);

                return (
                  <div key={spec.flag} className="flex flex-wrap items-center gap-2">
                    <span className={cn('font-mono text-xs font-medium', theme.text.strong)}>
                      {spec.flag}
                    </span>

                    {spec.value.kind === 'enum' && (
                      <select
                        id={optionValueId(spec.flag)}
                        value={optionValue}
                        onChange={(e) => setValue(spec.flag, e.target.value)}
                        disabled={disabled}
                        className={cn(theme.forms.input, 'w-32 px-2 py-1 text-sm')}
                      >
                        {spec.value.choices.map((choice) => (
                          <option key={choice} value={choice}>
                            {choice}
                          </option>
                        ))}
                      </select>
                    )}

                    {spec.value.kind === 'number' && (
                      <input
                        id={optionValueId(spec.flag)}
                        type="number"
                        value={optionValue}
                        onChange={(e) => setValue(spec.flag, e.target.value)}
                        disabled={disabled}
                        min={spec.value.min}
                        max={spec.value.max}
                        aria-invalid={invalid}
                        className={cn(
                          theme.forms.input,
                          'w-24 px-2 py-1 text-sm',
                          invalid && 'border-red-500! dark:border-red-500!'
                        )}
                      />
                    )}

                    {spec.value.kind === 'scale' && (
                      <input
                        id={optionValueId(spec.flag)}
                        type="text"
                        value={optionValue}
                        placeholder="service=2"
                        onChange={(e) => setValue(spec.flag, e.target.value)}
                        disabled={disabled}
                        aria-invalid={invalid}
                        className={cn(
                          theme.forms.input,
                          'w-40 px-2 py-1 text-sm font-mono',
                          invalid && 'border-red-500! dark:border-red-500!'
                        )}
                      />
                    )}

                    {invalid && (
                      <span className={cn('text-xs', theme.text.danger)}>
                        {invalidValueHint(spec)}
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {services.length > 0 && (
        <div>
          <div className="flex items-center justify-between mb-2">
            <label className={theme.forms.label}>Services (leave empty for all)</label>
            {selectedServices.length > 0 && (
              <button
                type="button"
                onClick={() => onChange({ ...value, services: [] })}
                disabled={disabled}
                className={cn(
                  'text-sm transition-colors',
                  theme.link.primary,
                  disabled && 'opacity-50'
                )}
              >
                Clear all
              </button>
            )}
          </div>

          <div className="grid grid-cols-2 gap-2 md:grid-cols-3 lg:grid-cols-4">
            {services.map((service) => {
              const serviceName = service.service_name || service.name;
              const isSelected = selectedServices.includes(serviceName);

              return (
                <button
                  key={service.name}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() =>
                    onChange({ ...value, services: toggle(selectedServices, serviceName) })
                  }
                  disabled={disabled}
                  className={cn(
                    theme.selectable.tileBase,
                    isSelected ? theme.selectable.tileActive : theme.selectable.tileInactive,
                    disabled ? theme.selectable.tileDisabled : 'cursor-pointer'
                  )}
                >
                  <div className="font-medium truncate" title={service.name}>
                    {service.name}
                  </div>
                  {service.service_name && service.service_name !== service.name && (
                    <div className="text-xs opacity-70 truncate" title={service.service_name}>
                      ({service.service_name})
                    </div>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
