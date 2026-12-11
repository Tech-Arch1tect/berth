import { ArrowDownIcon, ArrowUpIcon, XMarkIcon } from '@heroicons/react/24/outline';
import { cn } from '../../../shared/utils/cn';
import { theme } from '../../../shared/theme';
import { moveItem } from '../scheduleForm';

export interface ServerChoice {
  id: number;
  name: string;
  unavailableReason: string | null;
}

interface ServerOrderFieldProps {
  servers: ServerChoice[];
  value: number[];
  onChange: (serverIds: number[]) => void;
  error?: string;
}

const rowButton = cn('inline-flex min-h-[44px] items-center text-sm', theme.buttons.secondary);

export function ServerOrderField({ servers, value, onChange, error }: ServerOrderFieldProps) {
  const byId = new Map(servers.map((server) => [server.id, server]));
  const addable = servers.filter((server) => !value.includes(server.id));

  return (
    <div>
      <label htmlFor="schedule-add-server" className={theme.forms.label}>
        Servers, in rollout order
      </label>
      <p className={cn('mt-1 text-xs', theme.text.subtle)}>
        Servers are updated one at a time from the top. The first is the canary: if it fails, no
        other server is touched.
      </p>
      <select
        id="schedule-add-server"
        value=""
        onChange={(e) => {
          const id = Number(e.target.value);
          if (id) onChange([...value, id]);
        }}
        disabled={addable.length === 0}
        className={cn('mt-2', theme.forms.select)}
      >
        <option value="">
          {addable.length === 0 ? 'Every server is in the list' : 'Add server...'}
        </option>
        {addable.map((server) => (
          <option key={server.id} value={server.id} disabled={server.unavailableReason !== null}>
            {server.unavailableReason
              ? `${server.name} (${server.unavailableReason})`
              : server.name}
          </option>
        ))}
      </select>

      {value.length > 0 && (
        <ol
          className={cn(
            'mt-3 divide-y divide-zinc-200 rounded-md dark:divide-zinc-800',
            theme.surface.panel
          )}
        >
          {value.map((serverId, index) => {
            const server = byId.get(serverId);
            const name = server?.name ?? `Server #${serverId}`;
            return (
              <li key={serverId} className="flex flex-wrap items-center gap-2 px-3 py-2">
                <span className={cn('w-6 text-sm tabular-nums', theme.text.subtle)}>
                  {index + 1}
                </span>
                <div className="min-w-0 flex-1">
                  <span className={cn('text-sm font-medium', theme.text.strong)}>{name}</span>
                  {index === 0 && (
                    <span className={cn('ml-2', theme.badges.tag.base, theme.badges.tag.info)}>
                      Canary
                    </span>
                  )}
                  {server?.unavailableReason && (
                    <p className={cn('text-xs', theme.text.danger)}>{server.unavailableReason}</p>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-1">
                  <button
                    type="button"
                    onClick={() => onChange(moveItem(value, index, -1))}
                    disabled={index === 0}
                    aria-label={`Move ${name} up`}
                    className={cn(rowButton, 'disabled:opacity-50')}
                  >
                    <ArrowUpIcon className="h-4 w-4 mr-1" />
                    Up
                  </button>
                  <button
                    type="button"
                    onClick={() => onChange(moveItem(value, index, 1))}
                    disabled={index === value.length - 1}
                    aria-label={`Move ${name} down`}
                    className={cn(rowButton, 'disabled:opacity-50')}
                  >
                    <ArrowDownIcon className="h-4 w-4 mr-1" />
                    Down
                  </button>
                  <button
                    type="button"
                    onClick={() => onChange(value.filter((id) => id !== serverId))}
                    aria-label={`Remove ${name}`}
                    className={rowButton}
                  >
                    <XMarkIcon className="h-4 w-4 mr-1" />
                    Remove
                  </button>
                </div>
              </li>
            );
          })}
        </ol>
      )}
      {error && <p className={cn('mt-1 text-sm', theme.text.danger)}>{error}</p>}
    </div>
  );
}
