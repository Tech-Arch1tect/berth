import { PlusIcon, XMarkIcon } from '@heroicons/react/24/outline';
import { Button } from '../../../shared/components/Button';
import { CheckboxField, SelectField, TextField } from '../../../shared/components/TextField';
import { ToggleTile } from '../../../shared/components/ToggleTile';
import { cn } from '../../../shared/utils/cn';
import { theme } from '../../../shared/theme';
import {
  SCHEDULED_EXCLUDED_FLAGS,
  STEP_LABELS,
  commandLine,
  newStep,
  wrapInShell,
  type StepForm,
  type StepType,
} from '../scheduleForm';
import { OperationBuilder } from '../../operations/components/OperationBuilder';
import { OrderedRowActions } from './OrderedRowActions';

interface StepFieldsProps {
  step: StepForm;
  services: string[];
  onChange: (changes: Partial<StepForm>) => void;
}

function CommandFields({ step, onChange }: Omit<StepFieldsProps, 'services'>) {
  const setArguments = (values: string[]) => onChange({ arguments: values });
  return (
    <>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <TextField
          label="Service"
          mono
          value={step.service}
          onChange={(service) => onChange({ service })}
        />
        <TextField
          label="Timeout seconds"
          type="number"
          min={1}
          max={86400}
          value={step.timeoutSeconds}
          onChange={(timeoutSeconds) => onChange({ timeoutSeconds })}
        />
      </div>
      <fieldset>
        <legend className={theme.forms.label}>Command, one argument per row</legend>
        <p className={cn('mt-1 text-xs', theme.text.subtle)}>
          Arguments are passed as written, without a shell. For redirects or pipes, wrap the command
          in sh -c.
        </p>
        <ol className="mt-2 space-y-2">
          {step.arguments.map((argument, index) => (
            <li key={index} className="flex items-center gap-2">
              <input
                type="text"
                value={argument}
                aria-label={`Argument ${index + 1}`}
                onChange={(e) =>
                  setArguments(step.arguments.map((old, i) => (i === index ? e.target.value : old)))
                }
                className={cn('min-w-0 flex-1 font-mono text-sm', theme.forms.input)}
              />
              <Button
                icon={XMarkIcon}
                onClick={() => setArguments(step.arguments.filter((_, i) => i !== index))}
                aria-label={`Remove argument ${index + 1}`}
              >
                Remove
              </Button>
            </li>
          ))}
        </ol>
        <div className="mt-2 flex flex-wrap gap-2">
          <Button icon={PlusIcon} onClick={() => setArguments([...step.arguments, ''])}>
            Add argument
          </Button>
          <Button onClick={() => setArguments(wrapInShell(step.arguments))}>Wrap in sh -c</Button>
        </div>
        <p className={cn('mt-2 break-all font-mono text-xs', theme.text.muted)}>
          docker compose exec -T {step.service || 'SERVICE'} {commandLine(step.arguments)}
        </p>
      </fieldset>
    </>
  );
}

function WaitFields({ step, services, onChange }: StepFieldsProps) {
  const checkableServices = [...new Set([...services, ...step.services])];
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      <TextField
        label="Settle seconds"
        type="number"
        min={0}
        max={600}
        value={step.settleSeconds}
        onChange={(settleSeconds) => onChange({ settleSeconds })}
      />
      <TextField
        label="Timeout seconds"
        type="number"
        min={10}
        max={3600}
        value={step.timeoutSeconds}
        onChange={(timeoutSeconds) => onChange({ timeoutSeconds })}
      />
      <p className={cn('text-xs sm:col-span-2', theme.text.subtle)}>
        Services must be running, and one-shot services must have completed. Containers with a
        healthcheck must be healthy; others must run for the settle period without restarting,
        within the timeout.
      </p>
      {checkableServices.length > 0 && (
        <fieldset className="sm:col-span-2">
          <legend className={theme.forms.label}>Services to check (leave empty for all)</legend>
          <div className="mt-1 grid grid-cols-2 gap-2 md:grid-cols-3 lg:grid-cols-4">
            {checkableServices.map((service) => {
              const selected = step.services.includes(service);
              return (
                <ToggleTile
                  key={service}
                  label={service}
                  selected={selected}
                  onToggle={() =>
                    onChange({
                      services: selected
                        ? step.services.filter((name) => name !== service)
                        : [...step.services, service],
                    })
                  }
                />
              );
            })}
          </div>
        </fieldset>
      )}
    </div>
  );
}

function ComposeFields({ step, services, onChange }: StepFieldsProps) {
  return (
    <>
      <OperationBuilder
        value={step.operation}
        onChange={(operation) => onChange({ operation })}
        services={[...new Set([...services, ...step.operation.services])].map((name) => ({
          name,
        }))}
        excludedFlags={SCHEDULED_EXCLUDED_FLAGS}
        idPrefix={`step-${step.key}-option`}
      />
      <p className={cn('text-xs', theme.text.subtle)}>
        Volumes cannot be removed by a scheduled down.
        {services.length === 0 && ' The services appear once the stack can be read.'}
      </p>
    </>
  );
}

interface StepListFieldProps {
  steps: StepForm[];
  services: string[];
  onChange: (steps: StepForm[]) => void;
  errors: Record<string, string>;
}

export function StepListField({ steps, services, onChange, errors }: StepListFieldProps) {
  return (
    <div>
      <SelectField
        label="Steps, run in order"
        hint="After a step fails, the remaining steps of this target are skipped unless they run even after a failure."
        value=""
        onChange={(type) => type && onChange([...steps, newStep(type as StepType)])}
      >
        <option value="">Add step...</option>
        {Object.entries(STEP_LABELS).map(([type, label]) => (
          <option key={type} value={type}>
            {label}
          </option>
        ))}
      </SelectField>

      {steps.length > 0 && (
        <ol
          className={cn(
            'mt-3 divide-y divide-zinc-200 rounded-md dark:divide-zinc-800',
            theme.surface.panel
          )}
        >
          {steps.map((step, index) => {
            const title = STEP_LABELS[step.type];
            const error = errors[`step-${step.key}`];
            const fields = {
              step,
              services,
              onChange: (changes: Partial<StepForm>) =>
                onChange(steps.map((other, i) => (i === index ? { ...step, ...changes } : other))),
            };
            return (
              <li key={step.key} className="px-3 py-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className={cn('w-6 text-sm tabular-nums', theme.text.subtle)}>
                    {index + 1}
                  </span>
                  <span className={cn('min-w-0 flex-1 text-sm font-medium', theme.text.strong)}>
                    {title}
                    {step.runAfterFailure && (
                      <span className={cn('ml-2', theme.badges.tag.base, theme.badges.tag.info)}>
                        Runs after a failure
                      </span>
                    )}
                  </span>
                  <OrderedRowActions
                    items={steps}
                    index={index}
                    label={`step ${index + 1}, ${title}`}
                    onChange={onChange}
                  />
                </div>
                <div className="mt-2 min-w-0 space-y-3 sm:pl-8">
                  {step.type === 'compose' && <ComposeFields {...fields} />}
                  {step.type === 'command' && <CommandFields {...fields} />}
                  {step.type === 'wait_healthy' && <WaitFields {...fields} />}
                  <CheckboxField
                    label="Run even if an earlier step failed"
                    hint="For clean-up such as leaving maintenance mode. It runs however far the target got, so put the step it undoes first."
                    value={step.runAfterFailure}
                    onChange={(runAfterFailure) => fields.onChange({ runAfterFailure })}
                  />
                  {error && <p className={cn('text-sm', theme.text.danger)}>{error}</p>}
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}
