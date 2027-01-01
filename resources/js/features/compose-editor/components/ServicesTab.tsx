import { useState } from 'react';
import { PencilIcon, PlusIcon, TrashIcon } from '@heroicons/react/24/outline';
import { ConfirmationModal } from '../../../shared/components/ConfirmationModal';
import { cn } from '../../../shared/utils/cn';
import { theme } from '../../../shared/theme';
import { useComposeEditor } from './ComposeEditorProvider';
import { ServiceEditor } from './ServiceEditor';
import { AddServiceDialog } from './dialogs/AddServiceDialog';
import { RenameServiceDialog } from './dialogs/RenameServiceDialog';

interface ServicesTabProps {
  serverId: number;
  stackName: string;
  canManageSecrets: boolean;
  disabled: boolean;
  selected: string | null;
  onSelect: (name: string) => void;
}

type OpenDialog = { kind: 'add' } | { kind: 'rename' | 'remove'; name: string };

export function ServicesTab({ selected, onSelect, disabled, ...stack }: ServicesTabProps) {
  const { pending, serviceNames, getDependents, addService, renameService, deleteService } =
    useComposeEditor();
  const [dialog, setDialog] = useState<OpenDialog | null>(null);
  const close = () => setDialog(null);

  const shown = selected && serviceNames.includes(selected) ? selected : serviceNames[0];
  const renamed = Object.values(pending.renameServices);
  const renamedFrom = (except?: string) =>
    Object.keys(pending.renameServices).filter((name) => pending.renameServices[name] !== except);

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4 lg:flex-row">
      <div className="max-h-48 w-full shrink-0 overflow-y-auto lg:max-h-none lg:w-56">
        <div className="mb-2 flex items-center justify-between">
          <h4 className={theme.forms.compact.heading}>Services</h4>
          <button
            type="button"
            onClick={() => setDialog({ kind: 'add' })}
            disabled={disabled}
            aria-label="Add service"
            title="Add service"
            className={theme.forms.compact.addButton}
          >
            <PlusIcon className="h-4 w-4" />
          </button>
        </div>
        <div className="space-y-1">
          {serviceNames.map((name) => (
            <div
              key={name}
              className={cn(
                'flex items-center rounded-lg pr-1 text-sm transition-colors',
                name === shown
                  ? 'bg-teal-100 text-teal-700 dark:bg-teal-900/30 dark:text-teal-400'
                  : 'text-zinc-600 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-800'
              )}
            >
              <button
                type="button"
                aria-label={name}
                aria-current={name === shown}
                onClick={() => onSelect(name)}
                className="min-w-0 flex-1 truncate px-3 py-2 text-left"
              >
                {name}
                {name in pending.addServices && <span className="ml-1 text-xs">(new)</span>}
                {renamed.includes(name) && <span className="ml-1 text-xs">(renamed)</span>}
              </button>
              <button
                type="button"
                onClick={() => setDialog({ kind: 'rename', name })}
                disabled={disabled}
                aria-label={`Rename service ${name}`}
                title={`Rename service ${name}`}
                className={theme.forms.compact.iconButton}
              >
                <PencilIcon className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setDialog({ kind: 'remove', name })}
                disabled={disabled}
                aria-label={`Remove service ${name}`}
                title={`Remove service ${name}`}
                className={theme.forms.compact.removeButton}
              >
                <TrashIcon className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto border-t border-zinc-200 pt-4 dark:border-zinc-700 lg:border-l lg:border-t-0 lg:pl-4 lg:pt-0">
        {shown ? (
          <fieldset disabled={disabled} className="min-w-0">
            <ServiceEditor key={shown} name={shown} {...stack} />
          </fieldset>
        ) : (
          <p className={theme.text.muted}>No services yet. Add one to start.</p>
        )}
      </div>

      {dialog?.kind === 'add' && (
        <AddServiceDialog
          takenNames={[...serviceNames, ...renamedFrom()]}
          onAdd={(name, config) => {
            addService(name, config);
            onSelect(name);
            close();
          }}
          onClose={close}
        />
      )}
      {dialog?.kind === 'rename' && (
        <RenameServiceDialog
          name={dialog.name}
          dependents={getDependents(dialog.name)}
          takenNames={[
            ...serviceNames.filter((name) => name !== dialog.name),
            ...pending.deleteServices,
            ...renamedFrom(dialog.name),
          ]}
          onRename={(newName) => {
            renameService(dialog.name, newName);
            if (dialog.name === shown) onSelect(newName);
            close();
          }}
          onClose={close}
        />
      )}
      {dialog?.kind === 'remove' && (
        <ConfirmationModal
          isOpen
          variant="danger"
          showWarning={false}
          title="Remove Service"
          message={removalMessage(dialog.name, getDependents(dialog.name))}
          confirmText="Remove"
          onConfirm={() => {
            deleteService(dialog.name);
            close();
          }}
          onClose={close}
        />
      )}
    </div>
  );
}

function removalMessage(name: string, dependents: string[]): string {
  const message = `Remove ${name} from the compose file? Nothing changes until you save.`;
  if (dependents.length === 0) return message;
  const verb = dependents.length === 1 ? 'depends' : 'depend';
  return `${message} ${dependents.join(', ')} still ${verb} on it, and saving is refused until that dependency is removed.`;
}
