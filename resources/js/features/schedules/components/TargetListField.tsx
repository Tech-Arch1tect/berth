import { useState } from 'react';
import {
  ArrowDownIcon,
  ArrowUpIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  DocumentDuplicateIcon,
  XMarkIcon,
} from '@heroicons/react/24/outline';
import { cn } from '../../../shared/utils/cn';
import { theme } from '../../../shared/theme';
import { useDebounced } from '../../../shared/hooks/useDebounced';
import { useGetApiV1ServersServeridStacksStackname } from '../../../api/generated/stacks/stacks';
import { copySteps, isValidStackName, moveItem, newTarget, type TargetForm } from '../scheduleForm';
import { StepListField } from './StepListField';

export interface ServerOption {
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

const rowButton = cn('inline-flex min-h-[44px] items-center text-sm', theme.buttons.secondary);

function serverName(servers: ServerOption[], id: number) {
  return servers.find((server) => server.id === id)?.name ?? `Server #${id}`;
}

function TargetEditor({
  target,
  targets,
  servers,
  onChange,
  onAddTargets,
  errors,
}: {
  target: TargetForm;
  targets: TargetForm[];
  servers: ServerOption[];
  onChange: (changes: Partial<TargetForm>) => void;
  onAddTargets: (serverIds: number[]) => void;
  errors: Record<string, string>;
}) {
  const [copyServers, setCopyServers] = useState<number[]>([]);
  const id = (field: string) => `target-${target.key}-${field}`;
  const stackName = useDebounced(target.stackName.trim(), 300);
  const stackQuery = useGetApiV1ServersServeridStacksStackname(target.serverId, stackName, {
    query: { enabled: target.serverId > 0 && isValidStackName(stackName), retry: false },
  });
  const services = (stackQuery.data?.data?.services ?? []).map((service) => service.name);
  const otherTargets = targets.filter((other) => other.key !== target.key);

  return (
    <div className="mt-3 min-w-0 space-y-4 sm:pl-8">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div>
          <label htmlFor={id('server')} className={theme.forms.label}>
            Server
          </label>
          <select
            id={id('server')}
            value={target.serverId}
            onChange={(e) => onChange({ serverId: Number(e.target.value) })}
            className={cn('mt-1', theme.forms.select)}
          >
            {servers.map((server) => (
              <option key={server.id} value={server.id}>
                {server.name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor={id('stack')} className={theme.forms.label}>
            Stack
          </label>
          <input
            type="text"
            id={id('stack')}
            value={target.stackName}
            onChange={(e) => onChange({ stackName: e.target.value })}
            className={cn('mt-1 font-mono text-sm', theme.forms.input)}
          />
          {stackQuery.isError && (
            <p className={cn('mt-1 text-xs', theme.text.warning)}>
              The stack could not be read on this server, so its services are not listed.
            </p>
          )}
        </div>
      </div>

      <div>
        <label className={cn('inline-flex items-center gap-2 text-sm', theme.text.standard)}>
          <input
            type="checkbox"
            checked={!target.continueOnFailure}
            onChange={(e) => onChange({ continueOnFailure: !e.target.checked })}
          />
          Stop the run if this target fails
        </label>
        <p className={cn('text-xs', theme.text.subtle)}>
          Untick for independent work, so later targets still run. The run is still reported as
          failed.
        </p>
      </div>

      <StepListField
        fieldId={id('add-step')}
        steps={target.steps}
        services={services}
        onChange={(steps) => onChange({ steps })}
        errors={errors}
      />

      {otherTargets.length > 0 && (
        <div>
          <label htmlFor={id('copy-from')} className={theme.forms.label}>
            Copy steps from another target
          </label>
          <select
            id={id('copy-from')}
            value=""
            onChange={(e) => {
              const source = otherTargets.find((other) => other.key === Number(e.target.value));
              if (source) onChange({ steps: copySteps(source.steps) });
            }}
            className={cn('mt-1', theme.forms.select)}
          >
            <option value="">Replace these steps with...</option>
            {otherTargets.map((other) => (
              <option key={other.key} value={other.key}>
                {targets.indexOf(other) + 1}. {serverName(servers, other.serverId)} /{' '}
                {other.stackName || 'no stack'}
              </option>
            ))}
          </select>
        </div>
      )}

      <fieldset>
        <legend className={theme.forms.label}>Add these steps to other servers</legend>
        <p className={cn('mt-1 text-xs', theme.text.subtle)}>
          Adds one target per chosen server, on stack {target.stackName || 'with no name yet'}, with
          a copy of these steps.
        </p>
        <div className="mt-2 grid grid-cols-2 gap-2 md:grid-cols-3">
          {servers
            .filter((server) => server.id !== target.serverId)
            .map((server) => {
              const selected = copyServers.includes(server.id);
              return (
                <button
                  key={server.id}
                  type="button"
                  aria-pressed={selected}
                  onClick={() =>
                    setCopyServers(
                      selected
                        ? copyServers.filter((serverId) => serverId !== server.id)
                        : [...copyServers, server.id]
                    )
                  }
                  className={cn(
                    theme.selectable.tileBase,
                    selected ? theme.selectable.tileActive : theme.selectable.tileInactive,
                    'cursor-pointer'
                  )}
                >
                  <span className="block truncate font-medium" title={server.name}>
                    {server.name}
                  </span>
                </button>
              );
            })}
        </div>
        <button
          type="button"
          disabled={copyServers.length === 0}
          onClick={() => {
            onAddTargets(servers.map((s) => s.id).filter((sid) => copyServers.includes(sid)));
            setCopyServers([]);
          }}
          className={cn('mt-2', rowButton, 'disabled:opacity-50')}
        >
          {copyServers.length === 0
            ? 'Add targets'
            : copyServers.length === 1
              ? 'Add 1 target'
              : `Add ${copyServers.length} targets`}
        </button>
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

  const replace = (key: number, changes: Partial<TargetForm>) =>
    onChange(targets.map((target) => (target.key === key ? { ...target, ...changes } : target)));

  const insertAfter = (index: number, added: TargetForm[]) =>
    onChange([...targets.slice(0, index + 1), ...added, ...targets.slice(index + 1)]);

  return (
    <div>
      <label htmlFor="schedule-add-target" className={theme.forms.label}>
        Targets, run in order
      </label>
      <p className={cn('mt-1 text-xs', theme.text.subtle)}>
        Each target is a stack on a server with its own steps. Targets run one at a time from the
        top; a failed target stops the run unless it is set to carry on.
      </p>
      <select
        id="schedule-add-target"
        value=""
        onChange={(e) => {
          const serverId = Number(e.target.value);
          if (!serverId) return;
          const added = newTarget(serverId, targets[targets.length - 1]?.stackName ?? '');
          onChange([...targets, added]);
          setOpenKey(added.key);
        }}
        disabled={servers.length === 0}
        className={cn('mt-2', theme.forms.select)}
      >
        <option value="">Add target on server...</option>
        {servers.map((server) => (
          <option key={server.id} value={server.id}>
            {server.name}
          </option>
        ))}
      </select>

      {targets.length > 0 && (
        <ol
          className={cn(
            'mt-3 divide-y divide-zinc-200 rounded-md dark:divide-zinc-800',
            theme.surface.panel
          )}
        >
          {targets.map((target, index) => {
            const open = openKey === target.key;
            const title = `${serverName(servers, target.serverId)} / ${target.stackName.trim() || 'no stack'}`;
            const label = `target ${index + 1}, ${title}`;
            const problem = issues[target.key] ?? errors[`target-${target.key}`];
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
                      {open ? (
                        <ChevronDownIcon className="h-4 w-4 shrink-0" />
                      ) : (
                        <ChevronRightIcon className="h-4 w-4 shrink-0" />
                      )}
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
                  <div className="flex flex-wrap items-center gap-1">
                    <button
                      type="button"
                      onClick={() => onChange(moveItem(targets, index, -1))}
                      disabled={index === 0}
                      aria-label={`Move ${label} up`}
                      className={cn(rowButton, 'disabled:opacity-50')}
                    >
                      <ArrowUpIcon className="h-4 w-4 mr-1" />
                      Up
                    </button>
                    <button
                      type="button"
                      onClick={() => onChange(moveItem(targets, index, 1))}
                      disabled={index === targets.length - 1}
                      aria-label={`Move ${label} down`}
                      className={cn(rowButton, 'disabled:opacity-50')}
                    >
                      <ArrowDownIcon className="h-4 w-4 mr-1" />
                      Down
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const duplicate = {
                          ...newTarget(target.serverId, target.stackName, target.steps),
                          continueOnFailure: target.continueOnFailure,
                        };
                        insertAfter(index, [duplicate]);
                        setOpenKey(duplicate.key);
                      }}
                      aria-label={`Duplicate ${label}`}
                      className={rowButton}
                    >
                      <DocumentDuplicateIcon className="h-4 w-4 mr-1" />
                      Duplicate
                    </button>
                    <button
                      type="button"
                      onClick={() => onChange(targets.filter((t) => t.key !== target.key))}
                      aria-label={`Remove ${label}`}
                      className={rowButton}
                    >
                      <XMarkIcon className="h-4 w-4 mr-1" />
                      Remove
                    </button>
                  </div>
                </div>
                {open && (
                  <TargetEditor
                    target={target}
                    targets={targets}
                    servers={servers}
                    onChange={(changes) => replace(target.key, changes)}
                    onAddTargets={(serverIds) =>
                      insertAfter(
                        index,
                        serverIds.map((serverId) => ({
                          ...newTarget(serverId, target.stackName, target.steps),
                          continueOnFailure: target.continueOnFailure,
                        }))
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
