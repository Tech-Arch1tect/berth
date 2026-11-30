import React, { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  ArrowPathIcon,
  CheckIcon,
  ClipboardDocumentIcon,
  KeyIcon,
  PencilSquareIcon,
  PlusIcon,
  TrashIcon,
} from '@heroicons/react/24/outline';
import { cn } from '../../../shared/utils/cn';
import { theme } from '../../../shared/theme';
import { Table } from '../../../shared/components/Table';
import { Modal } from '../../../shared/components/Modal';
import { ConfirmationModal } from '../../../shared/components/ConfirmationModal';
import { LoadingSpinner } from '../../../shared/components/LoadingSpinner';
import { EmptyState } from '../../../shared/components/EmptyState';
import { formatRelativeTime } from '../../../shared/utils/formatters';
import { messageFromApiError } from '../../../shared/utils/api-errors';
import {
  getGetApiV1ServersServeridStacksStacknameSecretsQueryKey,
  useDeleteApiV1ServersServeridStacksStacknameSecretsName,
  useGetApiV1ServersServeridStacksStacknameSecrets,
  usePostApiV1ServersServeridStacksStacknameSecretsNameGenerate,
  usePutApiV1ServersServeridStacksStacknameSecretsName,
} from '../../../api/generated/secrets/secrets';
import type { Secret } from '../../../api/generated/models';
import { secretNameError } from '../secretName';
import {
  DEFAULT_GENERATE_SETTINGS,
  generateSettingsError,
  type GenerateSettings,
} from '../generateSettings';
import { GenerateSettingsFields } from './GenerateSettingsFields';

type ValueMode = 'generate' | 'enter';

interface SecretForm {
  name: string;
  mode: ValueMode;
  value: string;
  settings: GenerateSettings;
}

interface SecretsPanelProps {
  serverid: number;
  stackname: string;
}

export function SecretsPanel({ serverid, stackname }: SecretsPanelProps) {
  const queryClient = useQueryClient();
  const query = useGetApiV1ServersServeridStacksStacknameSecrets(serverid, stackname);
  const secrets = query.data?.data?.secrets ?? [];

  const setMutation = usePutApiV1ServersServeridStacksStacknameSecretsName();
  const generateMutation = usePostApiV1ServersServeridStacksStacknameSecretsNameGenerate();
  const deleteMutation = useDeleteApiV1ServersServeridStacksStacknameSecretsName();

  const [form, setForm] = useState<SecretForm | null>(null);
  const [editing, setEditing] = useState<Secret | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [toDelete, setToDelete] = useState<Secret | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);

  const refresh = () =>
    queryClient.invalidateQueries({
      queryKey: getGetApiV1ServersServeridStacksStacknameSecretsQueryKey(serverid, stackname),
    });

  const openAdd = () => {
    setEditing(null);
    setForm({ name: '', mode: 'generate', value: '', settings: DEFAULT_GENERATE_SETTINGS });
    setFormError(null);
  };

  const openSet = (secret: Secret) => {
    setEditing(secret);
    setForm({ name: secret.name, mode: 'enter', value: '', settings: DEFAULT_GENERATE_SETTINGS });
    setFormError(null);
  };

  const openGenerate = (secret: Secret) => {
    setEditing(secret);
    setForm({
      name: secret.name,
      mode: 'generate',
      value: '',
      settings: DEFAULT_GENERATE_SETTINGS,
    });
    setFormError(null);
  };

  const closeForm = () => {
    setForm(null);
    setEditing(null);
    setFormError(null);
  };

  const pending = setMutation.isPending || generateMutation.isPending;
  const regenerating = editing !== null && form?.mode === 'generate';
  const settingsError = form ? generateSettingsError(form.settings) : null;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form) return;
    const nameError = secretNameError(form.name);
    if (nameError) {
      setFormError(nameError);
      return;
    }
    if (form.mode === 'enter' && form.value.length === 0) {
      setFormError('Value is required');
      return;
    }
    try {
      if (form.mode === 'generate') {
        await generateMutation.mutateAsync({
          serverid,
          stackname,
          name: form.name,
          data: form.settings,
        });
      } else {
        await setMutation.mutateAsync({
          serverid,
          stackname,
          name: form.name,
          data: { value: form.value },
        });
      }
      closeForm();
      refresh();
    } catch (error) {
      setFormError(messageFromApiError(error, 'The secret could not be saved'));
    }
  };

  const confirmDelete = async () => {
    if (!toDelete) return;
    try {
      await deleteMutation.mutateAsync({ serverid, stackname, name: toDelete.name });
      setActionError(null);
      refresh();
    } catch (error) {
      setActionError(messageFromApiError(error, `${toDelete.name} could not be deleted`));
    } finally {
      setToDelete(null);
    }
  };

  const copyPath = async (path: string) => {
    await navigator.clipboard.writeText(path);
    setCopied(path);
    setTimeout(() => setCopied((current) => (current === path ? null : current)), 2000);
  };

  const actions = (secret: Secret) => (
    <div className="flex flex-wrap justify-end gap-2">
      <button
        type="button"
        onClick={() => openSet(secret)}
        aria-label={`Set value of ${secret.name}`}
        className={cn('inline-flex min-h-[44px] items-center text-sm', theme.buttons.secondary)}
      >
        <PencilSquareIcon className="h-4 w-4 mr-1.5" />
        Set value
      </button>
      <button
        type="button"
        onClick={() => openGenerate(secret)}
        aria-label={`Generate a new value for ${secret.name}`}
        className={cn('inline-flex min-h-[44px] items-center text-sm', theme.buttons.secondary)}
      >
        <ArrowPathIcon className="h-4 w-4 mr-1.5" />
        Generate
      </button>
      <button
        type="button"
        onClick={() => setToDelete(secret)}
        aria-label={`Delete ${secret.name}`}
        className={cn('inline-flex min-h-[44px] items-center text-sm', theme.buttons.danger)}
      >
        <TrashIcon className="h-4 w-4 mr-1.5" />
        Delete
      </button>
    </div>
  );

  const pathCell = (secret: Secret) => (
    <span className="inline-flex items-center gap-1">
      <span className={cn('font-mono text-xs break-all', theme.text.muted)}>{secret.path}</span>
      <button
        type="button"
        onClick={() => void copyPath(secret.path)}
        aria-label={`Copy the path of ${secret.name}`}
        className={cn(
          'inline-flex h-11 w-11 shrink-0 items-center justify-center',
          theme.buttons.ghost
        )}
      >
        {copied === secret.path ? (
          <CheckIcon className={cn('h-4 w-4', theme.text.success)} />
        ) : (
          <ClipboardDocumentIcon className={cn('h-4 w-4', theme.text.muted)} />
        )}
      </button>
    </span>
  );

  if (query.isLoading) {
    return <LoadingSpinner size="lg" text="Loading secrets..." />;
  }
  if (query.isError) {
    return (
      <EmptyState
        title="Secrets could not be loaded"
        description={messageFromApiError(
          query.error,
          'The server could not list this stack’s secrets.'
        )}
        variant="error"
      />
    );
  }

  const example = secrets[0]?.name ?? 'db_password';

  return (
    <div className="h-full overflow-auto">
      <div className="px-4 py-6 sm:px-6 lg:px-8 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <h2 className={cn('text-xl font-semibold', theme.text.strong)}>Secrets</h2>
            <p className={cn('mt-1 text-sm', theme.text.subtle)}>
              Stored on the server outside the stack directory. Values can be set or generated but
              never read back.
            </p>
          </div>
          <button
            type="button"
            onClick={openAdd}
            className={cn('inline-flex items-center', theme.buttons.primary)}
          >
            <PlusIcon className="h-5 w-5 mr-2" />
            Add Secret
          </button>
        </div>

        {actionError && (
          <div
            className={cn(
              'p-4 rounded-md border',
              theme.intent.danger.surface,
              theme.intent.danger.border
            )}
          >
            <p className={cn('text-sm', theme.intent.danger.textStrong)}>{actionError}</p>
          </div>
        )}

        <div className={theme.table.panel}>
          <Table<Secret>
            data={secrets}
            keyExtractor={(secret) => secret.name}
            emptyMessage="No secrets for this stack"
            emptyIcon={<KeyIcon className={cn('h-12 w-12 mx-auto', theme.text.info)} />}
            defaultSortKey="name"
            columns={[
              {
                key: 'name',
                header: 'Name',
                sortValue: (secret) => secret.name,
                render: (secret) => (
                  <span className={cn('font-mono text-sm font-medium', theme.text.strong)}>
                    {secret.name}
                  </span>
                ),
              },
              {
                key: 'updated_at',
                header: 'Last written',
                sortValue: (secret) => secret.updated_at,
                render: (secret) => (
                  <span className={cn('text-sm', theme.text.muted)} title={secret.updated_at}>
                    {formatRelativeTime(secret.updated_at)}
                  </span>
                ),
              },
              { key: 'path', header: 'Compose file path', render: pathCell },
              { key: 'actions', header: '', className: 'text-right', render: actions },
            ]}
            renderCard={(secret) => (
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className={cn('font-mono text-sm font-medium', theme.text.strong)}>
                    {secret.name}
                  </span>
                  <span className={cn('text-xs', theme.text.subtle)}>
                    {formatRelativeTime(secret.updated_at)}
                  </span>
                </div>
                {pathCell(secret)}
                {actions(secret)}
              </div>
            )}
          />
        </div>

        <div
          className={cn(
            'rounded-lg p-4 border',
            theme.intent.info.surface,
            theme.intent.info.border
          )}
        >
          <h3 className={cn('text-sm font-medium mb-2', theme.intent.info.textStrong)}>
            Using a secret in the compose file
          </h3>
          <p className={cn('text-xs mb-2', theme.intent.info.textMuted)}>
            Declare the secret with its path, attach it to the service, and point the image at the
            mounted file (most official images read <code>*_FILE</code> variables).
          </p>
          <pre
            className={cn(
              'text-xs rounded p-3 overflow-x-auto',
              theme.surface.code,
              theme.text.standard
            )}
          >
            {`services:
  db:
    environment:
      POSTGRES_PASSWORD_FILE: /run/secrets/${example}
    secrets:
      - ${example}
secrets:
  ${example}:
    file: ${secrets[0]?.path ?? `<path shown above>`}`}
          </pre>
        </div>
      </div>

      <Modal
        isOpen={form !== null}
        onClose={closeForm}
        title={
          regenerating
            ? `Generate a new value for ${editing?.name}`
            : editing
              ? `Set value of ${editing.name}`
              : 'Add Secret'
        }
        size="md"
        footer={
          <div className="flex justify-end gap-3">
            <button type="button" onClick={closeForm} className={theme.buttons.secondary}>
              Cancel
            </button>
            <button
              type="submit"
              form="secret-form"
              disabled={pending || (form?.mode === 'generate' && settingsError !== null)}
              className={cn(theme.buttons.primary, 'disabled:opacity-50')}
            >
              {pending ? 'Saving...' : regenerating ? 'Generate' : 'Save'}
            </button>
          </div>
        }
      >
        {form && (
          <form id="secret-form" onSubmit={submit} className="space-y-4">
            {regenerating ? (
              <div
                className={cn(
                  'p-4 rounded-md border',
                  theme.intent.warning.surface,
                  theme.intent.warning.border
                )}
              >
                <p className={cn('text-sm', theme.intent.warning.textStrong)}>
                  The current value is lost. Services using it (for example a database password)
                  must be updated to match.
                </p>
              </div>
            ) : (
              <p className={cn('text-sm', theme.text.muted)}>
                {editing
                  ? 'The new value replaces the current one. Containers pick it up when they are recreated.'
                  : 'The value is written on the server and can never be shown again.'}
              </p>
            )}
            {formError && (
              <div
                className={cn(
                  'p-4 rounded-md border',
                  theme.intent.danger.surface,
                  theme.intent.danger.border
                )}
              >
                <p className={cn('text-sm', theme.intent.danger.textStrong)}>{formError}</p>
              </div>
            )}
            {!editing && (
              <div>
                <label htmlFor="secret-name" className={theme.forms.label}>
                  Name
                </label>
                <input
                  id="secret-name"
                  type="text"
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  className={cn('mt-1 font-mono text-sm', theme.forms.input)}
                  placeholder="db_password"
                  autoComplete="off"
                />
              </div>
            )}
            {!editing && (
              <fieldset>
                <legend className={theme.forms.label}>Value</legend>
                <div className="mt-2 space-y-2">
                  {(
                    [
                      ['generate', 'Generate a random value'],
                      ['enter', 'Enter a value'],
                    ] as const
                  ).map(([mode, label]) => (
                    <label key={mode} className="flex cursor-pointer items-center gap-3">
                      <input
                        type="radio"
                        name="secret-value-mode"
                        checked={form.mode === mode}
                        onChange={() => setForm({ ...form, mode })}
                        className={theme.forms.checkbox}
                      />
                      <span className={cn('text-sm', theme.text.strong)}>{label}</span>
                    </label>
                  ))}
                </div>
              </fieldset>
            )}
            {form.mode === 'generate' && (
              <GenerateSettingsFields
                settings={form.settings}
                onChange={(settings) => setForm({ ...form, settings })}
              />
            )}
            {form.mode === 'generate' && settingsError && (
              <p className={cn('text-sm', theme.intent.danger.textMuted)}>{settingsError}</p>
            )}
            {form.mode === 'enter' && (
              <div>
                <label htmlFor="secret-value" className={theme.forms.label}>
                  {editing ? 'New value' : 'Secret value'}
                </label>
                <input
                  id="secret-value"
                  type="password"
                  value={form.value}
                  onChange={(e) => setForm({ ...form, value: e.target.value })}
                  className={cn('mt-1', theme.forms.input)}
                  autoComplete="new-password"
                />
              </div>
            )}
          </form>
        )}
      </Modal>

      <ConfirmationModal
        isOpen={toDelete !== null}
        onClose={() => setToDelete(null)}
        onConfirm={() => void confirmDelete()}
        title="Delete Secret"
        message={`Delete the secret "${toDelete?.name}" from this server? Running containers keep their copy until they are recreated; after that, services that reference it fail to start until it is set again.`}
        confirmText="Delete"
        variant="danger"
        isLoading={deleteMutation.isPending}
      />
    </div>
  );
}
