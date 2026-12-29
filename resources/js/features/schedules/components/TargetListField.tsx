import { useState } from 'react';
import { ChevronDownIcon, ChevronRightIcon } from '@heroicons/react/24/outline';
import { Button } from '../../../shared/components/Button';
import { CheckboxField, SelectField, TextField } from '../../../shared/components/TextField';
import { ToggleTile } from '../../../shared/components/ToggleTile';
import { cn } from '../../../shared/utils/cn';
import { theme } from '../../../shared/theme';
import { useDebounced } from '../../../shared/hooks/useDebounced';
import { useGetApiV1ServersServeridStacksStackname } from '../../../api/generated/stacks/stacks';
import { copySteps, isValidStackName, newTarget, type TargetForm } from '../scheduleForm';
import { OrderedRowActions } from './OrderedRowActions';
import { StepListField } from './StepListField';

interface ServerOption {
  id: number;
  name: string;
}

interface TargetListFieldProps {
  targets: TargetForm[];
  servers: ServerOption[];
  issues: Record<number, string | null>;
  onChange: (targets: TargetForm[]) => void;
  errors: Record<string, string>;
}

const targetTitle = (servers: ServerOption[], { serverId, stackName }: TargetForm) => {
  const server = servers.find(({ id }) => id === serverId)?.name ?? `Server #${serverId}`;
  return `${server} / ${stackName.trim() || 'no stack'}`;
};

const serverOptions = (servers: ServerOption[]) =>
  servers.map((server) => (
    <option key={server.id} value={server.id}>
      {server.name}
    </option>
  ));

const copyTarget = (target: TargetForm, serverId = target.serverId): TargetForm => ({
  ...newTarget(serverId, target.stackName, target.steps),
  continueOnFailure: target.continueOnFailure,
});

function TargetEditor({
  target,
  targets,
  servers,
  onChange,
  onAddTargets,
  errors,
}: Omit<TargetListFieldProps, 'issues' | 'onChange'> & {
  target: TargetForm;
  onChange: (changes: Partial<TargetForm>) => void;
  onAddTargets: (serverIds: number[]) => void;
}) {
  const [copyServers, setCopyServers] = useState<number[]>([]);
  const stackName = useDebounced(target.stackName.trim(), 300);
  const stackQuery = useGetApiV1ServersServeridStacksStackname(target.serverId, stackName, {
    query: { enabled: target.serverId > 0 && isValidStackName(stackName), retry: false },
  });
  const services = (stackQuery.data?.data?.services ?? []).map((service) => service.name);

  return (
    <div className="mt-3 min-w-0 space-y-4 sm:pl-8">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <SelectField
          label="Server"
          value={target.serverId}
          onChange={(serverId) => onChange({ serverId: Number(serverId) })}
        >
          {serverOptions(servers)}
        </SelectField>
        <div>
          <TextField
            label="Stack"
            mono
            value={target.stackName}
            onChange={(name) => onChange({ stackName: name })}
          />
          {stackQuery.isError && (
            <p className={cn('mt-1 text-xs', theme.text.warning)}>
              The stack could not be read on this server, so its services are not listed.
            </p>
          )}
        </div>
      </div>

      <CheckboxField
        label="Stop the run if this target fails"
        hint="Untick for independent work, so later targets still run. The run is still reported as failed."
        value={!target.continueOnFailure}
        onChange={(stop) => onChange({ continueOnFailure: !stop })}
      />

      <StepListField
        steps={target.steps}
        services={services}
        onChange={(steps) => onChange({ steps })}
        errors={errors}
      />

      {targets.length > 1 && (
        <SelectField
          label="Copy steps from another target"
          value=""
          onChange={(key) => {
            const source = targets.find((other) => other.key === Number(key));
            if (source) onChange({ steps: copySteps(source.steps) });
          }}
        >
          <option value="">Replace these steps with...</option>
          {targets.map(
            (other, index) =>
              other.key !== target.key && (
                <option key={other.key} value={other.key}>
                  {index + 1}. {targetTitle(servers, other)}
                </option>
              )
          )}
        </SelectField>
      )}

      <fieldset>
        <legend className={theme.forms.label}>Add these steps to other servers</legend>
        <p className={cn('mt-1 text-xs', theme.text.subtle)}>
          Adds one target per chosen server, on stack {target.stackName || 'with no name yet'}, with
          a copy of these steps.
        </p>
        <div className="mt-2 grid grid-cols-2 gap-2 md:grid-cols-3">
          {servers
            .filter(({ id }) => id !== target.serverId)
            .map(({ id, name }) => {
              const selected = copyServers.includes(id);
              return (
                <ToggleTile
                  key={id}
                  label={name}
                  selected={selected}
                  onToggle={() =>
                    setCopyServers(
                      selected ? copyServers.filter((other) => other !== id) : [...copyServers, id]
                    )
                  }
                />
              );
            })}
        </div>
        <Button
          className="mt-2"
          disabled={copyServers.length === 0}
          onClick={() => {
            onAddTargets(servers.map(({ id }) => id).filter((id) => copyServers.includes(id)));
            setCopyServers([]);
          }}
        >
          {copyServers.length === 0
            ? 'Add targets'
            : `Add ${copyServers.length} ${copyServers.length === 1 ? 'target' : 'targets'}`}
        </Button>
      </fieldset>
    </div>
  );
}

export function TargetListField({
  targets,
  servers,
  issues,
  onChange,
  errors,
}: TargetListFieldProps) {
  const [openKey, setOpenKey] = useState<number | null>(targets[0]?.key ?? null);

  const insertAfter = (index: number, added: TargetForm[]) =>
    onChange([...targets.slice(0, index + 1), ...added, ...targets.slice(index + 1)]);

  return (
    <div>
      <SelectField
        label="Targets, run in order"
        hint="Each target is a stack on a server with its own steps. Targets run one at a time from the top; a failed target stops the run unless it is set to carry on."
        value=""
        onChange={(serverId) => {
          if (!serverId) return;
          const added = newTarget(Number(serverId), targets[targets.length - 1]?.stackName ?? '');
          onChange([...targets, added]);
          setOpenKey(added.key);
        }}
        disabled={servers.length === 0}
      >
        <option value="">Add target on server...</option>
        {serverOptions(servers)}
      </SelectField>

      {targets.length > 0 && (
        <ol
          className={cn(
            'mt-3 divide-y divide-zinc-200 rounded-md dark:divide-zinc-800',
            theme.surface.panel
          )}
        >
          {targets.map((target, index) => {
            const open = openKey === target.key;
            const title = targetTitle(servers, target);
            const Chevron = open ? ChevronDownIcon : ChevronRightIcon;
            const hiddenStepError =
              !open && target.steps.some((step) => errors[`step-${step.key}`])
                ? 'Correct the steps marked in this target'
                : undefined;
            const problem = issues[target.key] ?? errors[`target-${target.key}`] ?? hiddenStepError;
            return (
              <li key={target.key} className="px-3 py-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className={cn('w-6 text-sm tabular-nums', theme.text.subtle)}>
                    {index + 1}
                  </span>
                  <div className="min-w-0 flex-1">
                    <button
                      type="button"
                      onClick={() => setOpenKey(open ? null : target.key)}
                      aria-expanded={open}
                      className={cn(
                        'inline-flex min-h-[44px] max-w-full items-center gap-1 text-left text-sm font-medium',
                        theme.text.strong
                      )}
                    >
                      <Chevron className="h-4 w-4 shrink-0" />
                      <span className="truncate">{title}</span>
                    </button>
                    <span className={cn('ml-2 text-xs', theme.text.subtle)}>
                      {target.steps.length === 1 ? '1 step' : `${target.steps.length} steps`}
                    </span>
                    {target.continueOnFailure && (
                      <span className={cn('ml-2', theme.badges.tag.base, theme.badges.tag.info)}>
                        Carries on after a failure
                      </span>
                    )}
                    {problem && <p className={cn('text-xs', theme.text.danger)}>{problem}</p>}
                  </div>
                  <OrderedRowActions
                    items={targets}
                    index={index}
                    label={`target ${index + 1}, ${title}`}
                    onChange={onChange}
                    onDuplicate={() => {
                      const duplicate = copyTarget(target);
                      insertAfter(index, [duplicate]);
                      setOpenKey(duplicate.key);
                    }}
                  />
                </div>
                {open && (
                  <TargetEditor
                    target={target}
                    targets={targets}
                    servers={servers}
                    onChange={(changes) =>
                      onChange(
                        targets.map((other, i) => (i === index ? { ...target, ...changes } : other))
                      )
                    }
                    onAddTargets={(serverIds) =>
                      insertAfter(
                        index,
                        serverIds.map((serverId) => copyTarget(target, serverId))
                      )
                    }
                    errors={errors}
                  />
                )}
              </li>
            );
          })}
        </ol>
      )}
      {errors.targets && <p className={cn('mt-1 text-sm', theme.text.danger)}>{errors.targets}</p>}
    </div>
  );
}
