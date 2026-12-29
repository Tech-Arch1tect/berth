import { useState, type FormEvent } from 'react';
import { PlusIcon } from '@heroicons/react/24/outline';
import { Button } from '../../../../shared/components/Button';
import { TextField } from '../../../../shared/components/TextField';
import { cn } from '../../../../shared/utils/cn';
import { theme } from '../../../../shared/theme';
import type { ResourceConfigs, ResourceKind } from '../../types';
import { useComposeEditor } from '../ComposeEditorProvider';
import { Disclosure, RemoveButton } from '../primitives/FieldSection';
import { NetworkFields, SourceFields, VolumeFields } from './resourceFields';

const NAMES: Record<ResourceKind, string> = {
  networks: 'network',
  volumes: 'volume',
  secrets: 'secret',
  configs: 'config',
};

interface ResourceTabProps {
  kind: ResourceKind;
  disabled: boolean;
}

export function ResourceTab({ kind, disabled }: ResourceTabProps) {
  const { getResources, setResources } = useComposeEditor();
  const [newName, setNewName] = useState('');
  const [error, setError] = useState<string>();
  const [justAdded, setJustAdded] = useState<string | null>(null);
  const resources = getResources(kind);
  const names = Object.keys(resources);
  const noun = NAMES[kind];
  const title = noun[0].toUpperCase() + noun.slice(1);

  const add = (event: FormEvent) => {
    event.preventDefault();
    const name = newName.trim();
    if (name in resources) {
      setError(`${name} already exists`);
    } else if (!/^[a-zA-Z0-9._-]+$/.test(name)) {
      setError('Use letters, numbers, dots, hyphens and underscores only');
    } else {
      setResources(kind, { ...resources, [name]: {} });
      setJustAdded(name);
      setNewName('');
    }
  };

  return (
    <div className="space-y-4">
      <h3 className={cn('text-lg font-semibold', theme.text.strong)}>{title}s</h3>
      <form onSubmit={add} className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <TextField
            label={`New ${noun} name`}
            labelClassName="sr-only"
            value={newName}
            onChange={(name) => {
              setNewName(name);
              setError(undefined);
            }}
            error={error}
            placeholder={`New ${noun} name`}
            disabled={disabled}
          />
        </div>
        <Button
          type="submit"
          tone="primary"
          icon={PlusIcon}
          className="mt-1 shrink-0"
          disabled={disabled || !newName.trim()}
        >
          Add {title}
        </Button>
      </form>

      {names.length === 0 && (
        <p className={cn('py-4 text-sm italic', theme.text.muted)}>
          No {kind} defined. Add a {noun} above.
        </p>
      )}
      {names.map((name) => (
        <Disclosure
          key={name}
          defaultOpen={name === justAdded}
          title={
            <>
              <span className="font-mono">{name}</span>
              <span className={cn('text-xs', theme.text.subtle)}>{describe(resources[name])}</span>
            </>
          }
          action={
            <RemoveButton
              label={`Remove ${name}`}
              onClick={() => {
                const { [name]: _, ...rest } = resources;
                setResources(kind, rest);
              }}
              disabled={disabled}
            />
          }
        >
          <ResourceFields
            kind={kind}
            name={name}
            config={resources[name]}
            onChange={(config) => setResources(kind, { ...resources, [name]: config })}
            disabled={disabled}
          />
        </Disclosure>
      ))}
    </div>
  );
}

type ResourceConfig = ResourceConfigs[ResourceKind];

function describe(config: ResourceConfig): string {
  if (config.external) return 'external';
  if ('file' in config && config.file) return 'file';
  if ('environment' in config && config.environment) return 'env';
  if ('content' in config && config.content !== undefined) return 'inline';
  return '';
}

interface ResourceFieldsProps {
  kind: ResourceKind;
  name: string;
  config: ResourceConfig;
  onChange: (config: ResourceConfig) => void;
  disabled: boolean;
}

function ResourceFields({ kind, ...fields }: ResourceFieldsProps) {
  switch (kind) {
    case 'networks':
      return <NetworkFields {...fields} />;
    case 'volumes':
      return <VolumeFields {...fields} />;
    default:
      return <SourceFields {...fields} noun={NAMES[kind]} />;
  }
}
