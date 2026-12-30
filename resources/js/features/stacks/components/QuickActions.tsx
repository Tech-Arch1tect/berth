import { useState, type ComponentType } from 'react';
import {
  ArrowDownCircleIcon,
  ArrowPathIcon,
  ArrowUpCircleIcon,
  CloudArrowDownIcon,
  CommandLineIcon,
  PlayIcon,
  StopCircleIcon,
} from '@heroicons/react/24/outline';
import type { ComposeService } from '../../../api/generated/models';
import { ConfirmationModal } from '../../../shared/components/ConfirmationModal';
import { useServerStack } from '../../../shared/contexts/ServerStackContext';
import { cn } from '../../../shared/utils/cn';
import { theme } from '../../../shared/theme';
import { useTerminalPanel } from '../../terminal/contexts/TerminalPanelContext';
import { containerActivity, isRunning } from '../utils/statusHelpers';

export interface QuickOperations {
  running?: { command: string; service?: string };
  run: (command: string, service?: string) => void;
}

interface Action {
  label: string;
  icon: ComponentType<{ className?: string }>;
  colour: string;
  when?: keyof ReturnType<typeof containerActivity>;
}

const ACTIONS: Record<string, Action> = {
  up: {
    label: 'Up',
    icon: ArrowUpCircleIcon,
    colour:
      'bg-teal-100 text-teal-700 hover:bg-teal-200 dark:bg-teal-500/30 dark:text-teal-100 dark:hover:bg-teal-500/45',
  },
  start: {
    label: 'Start',
    icon: PlayIcon,
    colour:
      'bg-emerald-100 text-emerald-700 hover:bg-emerald-200 dark:bg-emerald-500/25 dark:text-emerald-100 dark:hover:bg-emerald-500/40',
    when: 'stopped',
  },
  stop: {
    label: 'Stop',
    icon: StopCircleIcon,
    colour:
      'bg-rose-100 text-rose-700 hover:bg-rose-200 dark:bg-rose-500/25 dark:text-rose-100 dark:hover:bg-rose-500/40',
    when: 'active',
  },
  restart: {
    label: 'Restart',
    icon: ArrowPathIcon,
    colour:
      'bg-blue-100 text-blue-700 hover:bg-blue-200 dark:bg-blue-500/30 dark:text-blue-100 dark:hover:bg-blue-500/45',
    when: 'active',
  },
  pull: {
    label: 'Pull',
    icon: CloudArrowDownIcon,
    colour:
      'bg-indigo-100 text-indigo-700 hover:bg-indigo-200 dark:bg-indigo-500/25 dark:text-indigo-100 dark:hover:bg-indigo-500/40',
  },
  down: {
    label: 'Down',
    icon: ArrowDownCircleIcon,
    colour:
      'bg-amber-100 text-amber-700 hover:bg-amber-200 dark:bg-amber-500/25 dark:text-amber-100 dark:hover:bg-amber-500/40',
    when: 'exists',
  },
};

const TERMINAL: Action = {
  label: 'Terminal',
  icon: CommandLineIcon,
  colour:
    'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-500/25 dark:text-slate-100 dark:hover:bg-slate-500/40',
};

function ActionButton({
  action: { label, icon: Icon, colour },
  title,
  busy = false,
  disabled,
  onClick,
}: {
  action: Action;
  title: string;
  busy?: boolean;
  disabled: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      title={title}
      aria-label={title}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        'inline-flex min-h-11 flex-1 items-center justify-center gap-1 px-2 text-xs font-medium transition-colors lg:min-w-[4.5rem] lg:flex-none lg:px-2.5 pointer-fine:min-h-8',
        'focus-visible:z-10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-teal-500',
        'disabled:cursor-not-allowed disabled:opacity-50',
        colour
      )}
    >
      {busy ? (
        <span className={cn(theme.effects.spinnerSm, 'border-current')} />
      ) : (
        <Icon className="h-3.5 w-3.5" />
      )}
      <span className="hidden lg:inline">{busy ? `${label}...` : label}</span>
    </button>
  );
}

interface QuickActionsProps {
  target: ComposeService[] | ComposeService;
  operations: QuickOperations;
  heading?: string;
}

export function QuickActions({ target, operations: { running, run }, heading }: QuickActionsProps) {
  const { serverId, stackName } = useServerStack();
  const { openTerminal } = useTerminalPanel();
  const [askingDown, setAskingDown] = useState(false);

  const service = Array.isArray(target) ? undefined : target;
  const containers = (Array.isArray(target) ? target : [target]).flatMap(
    (item) => item.containers ?? []
  );
  const activity = containerActivity(containers);
  const terminalContainer = service && containers.find(isRunning);
  const name = service?.name ?? stackName;

  return (
    <div className="flex w-full items-stretch overflow-hidden rounded-lg border border-zinc-200 dark:border-zinc-700 lg:w-fit">
      {heading && (
        <span
          className={cn(
            'flex items-center border-r border-zinc-200 px-3 text-xs font-semibold uppercase tracking-wide dark:border-zinc-700',
            theme.surface.code,
            theme.text.muted
          )}
        >
          {heading}
        </span>
      )}
      {Object.entries(ACTIONS)
        .filter(([, { when }]) => !when || activity[when])
        .map(([command, action]) => (
          <ActionButton
            key={command}
            action={action}
            title={['docker compose', command, service?.name].filter(Boolean).join(' ')}
            busy={running?.command === command && running.service === service?.name}
            disabled={!!running}
            onClick={() => (command === 'down' ? setAskingDown(true) : run(command, service?.name))}
          />
        ))}
      {terminalContainer && (
        <ActionButton
          action={TERMINAL}
          title={`Open terminal for ${name}`}
          disabled={!!running}
          onClick={() =>
            openTerminal({
              serverid: serverId,
              stackname: stackName,
              serviceName: name,
              containerName: terminalContainer.name,
            })
          }
        />
      )}
      <ConfirmationModal
        isOpen={askingDown}
        onClose={() => setAskingDown(false)}
        onConfirm={() => {
          setAskingDown(false);
          run('down', service?.name);
        }}
        title={`Take down ${name}?`}
        message={
          service
            ? `This stops and removes the containers of ${name}. Its volumes are kept.`
            : `This stops and removes the containers and networks of ${name}. Its files and volumes are kept.`
        }
        confirmText="Take down"
      />
    </div>
  );
}
