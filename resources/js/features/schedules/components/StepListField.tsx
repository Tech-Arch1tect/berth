import { ArrowDownIcon, ArrowUpIcon, PlusIcon, XMarkIcon } from '@heroicons/react/24/outline';
import { cn } from '../../../shared/utils/cn';
import { theme } from '../../../shared/theme';
import {
  STEP_LABELS,
  commandLine,
  moveItem,
  newStep,
  wrapInShell,
  type StepForm,
  type StepType,
} from '../scheduleForm';

interface JobServer {
  id: number;
  name: string;
}

interface StepListFieldProps {
  steps: StepForm[];
  servers: JobServer[];
  onChange: (steps: StepForm[]) => void;
  errors: Record<string, string>;
}

const rowButton = cn('inline-flex min-h-[44px] items-center text-sm', theme.buttons.secondary);

function StepFields({
  step,
  servers,
  onChange,
}: {
  step: StepForm;
  servers: JobServer[];
  onChange: (changes: Partial<StepForm>) => void;
}) {
  const id = (field: string) => `step-${step.key}-${field}`;
  const setArgument = (index: number, value: string) =>
    onChange({ arguments: step.arguments.map((argument, i) => (i === index ? value : argument)) });

  return (
    <div className="mt-2 min-w-0 space-y-3 sm:pl-8">
      {step.type === 'command' && (
        <>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor={id('service')} className={theme.forms.label}>
                Service
              </label>
              <input
                type="text"
                id={id('service')}
                value={step.service}
                onChange={(e) => onChange({ service: e.target.value })}
                className={cn('mt-1 font-mono text-sm', theme.forms.input)}
              />
            </div>
            <div>
              <label htmlFor={id('timeout')} className={theme.forms.label}>
                Timeout seconds
              </label>
              <input
                type="number"
                id={id('timeout')}
                min={1}
                max={86400}
                value={step.timeoutSeconds}
                onChange={(e) => onChange({ timeoutSeconds: e.target.value })}
                className={cn('mt-1', theme.forms.input)}
              />
            </div>
          </div>
          <fieldset>
            <legend className={theme.forms.label}>Command, one argument per row</legend>
            <p className={cn('mt-1 text-xs', theme.text.subtle)}>
              Arguments are passed as written, without a shell. For redirects or pipes, wrap the
              command in sh -c.
            </p>
            <ol className="mt-2 space-y-2">
              {step.arguments.map((argument, index) => (
                <li key={index} className="flex items-center gap-2">
                  <input
                    type="text"
                    value={argument}
                    aria-label={`Argument ${index + 1}`}
                    onChange={(e) => setArgument(index, e.target.value)}
                    className={cn('min-w-0 flex-1 font-mono text-sm', theme.forms.input)}
                  />
                  <button
                    type="button"
                    onClick={() =>
                      onChange({ arguments: step.arguments.filter((_, i) => i !== index) })
                    }
                    aria-label={`Remove argument ${index + 1}`}
                    className={rowButton}
                  >
                    <XMarkIcon className="h-4 w-4 mr-1" />
                    Remove
                  </button>
                </li>
              ))}
            </ol>
            <div className="mt-2 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => onChange({ arguments: [...step.arguments, ''] })}
                className={rowButton}
              >
                <PlusIcon className="h-4 w-4 mr-1" />
                Add argument
              </button>
              <button
                type="button"
                onClick={() => onChange({ arguments: wrapInShell(step.arguments) })}
                className={rowButton}
              >
                Wrap in sh -c
              </button>
            </div>
            <p className={cn('mt-2 break-all font-mono text-xs', theme.text.muted)}>
              docker compose exec -T {step.service || 'SERVICE'} {commandLine(step.arguments)}
            </p>
          </fieldset>
        </>
      )}

      {step.type === 'wait_healthy' && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor={id('settle')} className={theme.forms.label}>
              Settle seconds
            </label>
            <input
              type="number"
              id={id('settle')}
              min={0}
              max={600}
              value={step.settleSeconds}
              onChange={(e) => onChange({ settleSeconds: e.target.value })}
              className={cn('mt-1', theme.forms.input)}
            />
          </div>
          <div>
            <label htmlFor={id('timeout')} className={theme.forms.label}>
              Timeout seconds
            </label>
            <input
              type="number"
              id={id('timeout')}
              min={10}
              max={3600}
              value={step.timeoutSeconds}
              onChange={(e) => onChange({ timeoutSeconds: e.target.value })}
              className={cn('mt-1', theme.forms.input)}
            />
          </div>
          <p className={cn('text-xs sm:col-span-2', theme.text.subtle)}>
            Containers with a healthcheck must be healthy; others must run for the settle period
            without restarting, within the timeout.
          </p>
        </div>
      )}

      {servers.length > 1 && (
        <fieldset>
          <legend className={theme.forms.label}>Runs on</legend>
          <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1">
            <label className={cn('inline-flex items-center gap-2 text-sm', theme.text.standard)}>
              <input
                type="radio"
                name={id('servers')}
                checked={!step.onlySomeServers}
                onChange={() => onChange({ onlySomeServers: false, serverIds: [] })}
              />
              Every server
            </label>
            <label className={cn('inline-flex items-center gap-2 text-sm', theme.text.standard)}>
              <input
                type="radio"
                name={id('servers')}
                checked={step.onlySomeServers}
                onChange={() => onChange({ onlySomeServers: true })}
              />
              Only these servers
            </label>
          </div>
          {step.onlySomeServers && (
            <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1">
              {servers.map((server) => (
                <label
                  key={server.id}
                  className={cn('inline-flex items-center gap-2 text-sm', theme.text.standard)}
                >
                  <input
                    type="checkbox"
                    checked={step.serverIds.includes(server.id)}
                    onChange={(e) =>
                      onChange({
                        serverIds: e.target.checked
                          ? servers
                              .map((s) => s.id)
                              .filter((sid) => sid === server.id || step.serverIds.includes(sid))
                          : step.serverIds.filter((sid) => sid !== server.id),
                      })
                    }
                  />
                  {server.name}
                </label>
              ))}
            </div>
          )}
        </fieldset>
      )}

      <div>
        <label className={cn('inline-flex items-center gap-2 text-sm', theme.text.standard)}>
          <input
            type="checkbox"
            checked={step.runAfterFailure}
            onChange={(e) => onChange({ runAfterFailure: e.target.checked })}
          />
          Run even if an earlier step failed
        </label>
        <p className={cn('text-xs', theme.text.subtle)}>
          For clean-up such as leaving maintenance mode. It runs however far the server got, so put
          the step it undoes first.
        </p>
      </div>
    </div>
  );
}

export function StepListField({ steps, servers, onChange, errors }: StepListFieldProps) {
  const replace = (key: number, changes: Partial<StepForm>) =>
    onChange(steps.map((step) => (step.key === key ? { ...step, ...changes } : step)));

  return (
    <div>
      <label htmlFor="schedule-add-step" className={theme.forms.label}>
        Steps, run on each server in order
      </label>
      <p className={cn('mt-1 text-xs', theme.text.subtle)}>
        After a step fails, the remaining steps on that server are skipped unless they run even
        after a failure, and no further server is started.
      </p>
      <select
        id="schedule-add-step"
        value=""
        onChange={(e) => {
          const type = e.target.value as StepType;
          if (type) onChange([...steps, newStep(type)]);
        }}
        className={cn('mt-2', theme.forms.select)}
      >
        <option value="">Add step...</option>
        {(Object.keys(STEP_LABELS) as StepType[]).map((type) => (
          <option key={type} value={type}>
            {STEP_LABELS[type]}
          </option>
        ))}
      </select>

      {steps.length > 0 && (
        <ol
          className={cn(
            'mt-3 divide-y divide-zinc-200 rounded-md dark:divide-zinc-800',
            theme.surface.panel
          )}
        >
          {steps.map((step, index) => {
            const label = `step ${index + 1}, ${STEP_LABELS[step.type]}`;
            return (
              <li key={step.key} className="px-3 py-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className={cn('w-6 text-sm tabular-nums', theme.text.subtle)}>
                    {index + 1}
                  </span>
                  <span className={cn('min-w-0 flex-1 text-sm font-medium', theme.text.strong)}>
                    {STEP_LABELS[step.type]}
                    {step.runAfterFailure && (
                      <span className={cn('ml-2', theme.badges.tag.base, theme.badges.tag.info)}>
                        Runs after a failure
                      </span>
                    )}
                  </span>
                  <div className="flex flex-wrap items-center gap-1">
                    <button
                      type="button"
                      onClick={() => onChange(moveItem(steps, index, -1))}
                      disabled={index === 0}
                      aria-label={`Move ${label} up`}
                      className={cn(rowButton, 'disabled:opacity-50')}
                    >
                      <ArrowUpIcon className="h-4 w-4 mr-1" />
                      Up
                    </button>
                    <button
                      type="button"
                      onClick={() => onChange(moveItem(steps, index, 1))}
                      disabled={index === steps.length - 1}
                      aria-label={`Move ${label} down`}
                      className={cn(rowButton, 'disabled:opacity-50')}
                    >
                      <ArrowDownIcon className="h-4 w-4 mr-1" />
                      Down
                    </button>
                    <button
                      type="button"
                      onClick={() => onChange(steps.filter((s) => s.key !== step.key))}
                      aria-label={`Remove ${label}`}
                      className={rowButton}
                    >
                      <XMarkIcon className="h-4 w-4 mr-1" />
                      Remove
                    </button>
                  </div>
                </div>
                <StepFields
                  step={step}
                  servers={servers}
                  onChange={(changes) => replace(step.key, changes)}
                />
                {errors[`step-${step.key}`] && (
                  <p className={cn('mt-1 text-sm sm:pl-8', theme.text.danger)}>
                    {errors[`step-${step.key}`]}
                  </p>
                )}
              </li>
            );
          })}
        </ol>
      )}
      {errors.steps && <p className={cn('mt-1 text-sm', theme.text.danger)}>{errors.steps}</p>}
    </div>
  );
}
