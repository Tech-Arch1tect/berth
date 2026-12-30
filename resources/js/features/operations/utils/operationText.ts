import type { TrackedOperation } from '../contexts/OperationsContext';

export interface OperationOutcome {
  succeeded: boolean | null;
  message: string;
}

const WORDS: Record<string, { name: string; starting: string; done?: string }> = {
  up: { name: 'Up', starting: 'Bringing up' },
  down: { name: 'Down', starting: 'Taking down' },
  start: { name: 'Start', starting: 'Starting' },
  stop: { name: 'Stop', starting: 'Stopping' },
  restart: { name: 'Restart', starting: 'Restarting' },
  pull: { name: 'Pull', starting: 'Pulling images for' },
  'create-archive': {
    name: 'Creating the archive',
    starting: 'Creating an archive in',
    done: 'Archive created',
  },
  'extract-archive': {
    name: 'Extracting the archive',
    starting: 'Extracting an archive in',
    done: 'Archive extracted',
  },
};

const wordsFor = (command: string) =>
  WORDS[command] ?? { name: command, starting: `Running ${command} on` };

export const operationName = (command: string) => wordsFor(command).name;

export const startingText = (command: string, target: string) =>
  `${wordsFor(command).starting} ${target}...`;

const failureReason = ({ lines, summary }: TrackedOperation) => {
  const lastOf = (type: string) =>
    lines.filter((line) => line.type === type && line.data?.trim()).pop()?.data;
  return (lastOf('error') ?? lastOf('stderr') ?? summary)?.trim();
};

export function outcomeOf(operation: TrackedOperation): OperationOutcome {
  const { command, succeeded, summary } = operation;
  const { name, done } = wordsFor(command);
  if (succeeded) return { succeeded, message: done ?? (summary || `${name} finished`) };
  if (succeeded === false) {
    const reason = failureReason(operation);
    return { succeeded, message: reason ? `${name} failed: ${reason}` : `${name} failed` };
  }
  return {
    succeeded: null,
    message: `${name}: berth lost track of this operation. It may still be running; see Activity.`,
  };
}
