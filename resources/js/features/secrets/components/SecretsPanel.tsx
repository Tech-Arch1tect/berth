import {
  ArrowPathIcon,
  KeyIcon,
  PencilSquareIcon,
  PlusIcon,
  TrashIcon,
} from '@heroicons/react/24/outline';
import { cn } from '../../../shared/utils/cn';
import { theme } from '../../../shared/theme';
import { Banner } from '../../../shared/components/Banner';
import { Button } from '../../../shared/components/Button';
import { ConfirmationModal } from '../../../shared/components/ConfirmationModal';
import { CopyButton } from '../../../shared/components/CopyButton';
import { EmptyState } from '../../../shared/components/EmptyState';
import { FormModal } from '../../../shared/components/FormModal';
import { LoadingSpinner } from '../../../shared/components/LoadingSpinner';
import { Table } from '../../../shared/components/Table';
import { TextField } from '../../../shared/components/TextField';
import { useDeleteConfirm } from '../../../shared/hooks/useDeleteConfirm';
import { useFormModal } from '../../../shared/hooks/useFormModal';
import { formatRelativeTime } from '../../../shared/utils/formatters';
import { messageFromApiError } from '../../../shared/utils/api-errors';
import {
  deleteApiV1ServersServeridStacksStacknameSecretsName,
  getGetApiV1ServersServeridStacksStacknameSecretsQueryKey,
  postApiV1ServersServeridStacksStacknameSecretsNameGenerate,
  putApiV1ServersServeridStacksStacknameSecretsName,
  useGetApiV1ServersServeridStacksStacknameSecrets,
} from '../../../api/generated/secrets/secrets';
import type { Secret } from '../../../api/generated/models';
import { secretNameError } from '../secretName';
import { DEFAULT_GENERATE_SETTINGS, generateSettingsError } from '../generateSettings';
import { GenerateSettingsFields } from './GenerateSettingsFields';

type ValueMode = 'generate' | 'enter';

const EMPTY_FORM = {
  name: '',
  mode: 'generate' as ValueMode,
  value: '',
  settings: DEFAULT_GENERATE_SETTINGS,
};

const VALUE_MODES: [ValueMode, string][] = [
  ['generate', 'Generate a random value'],
  ['enter', 'Enter a value'],
];

interface SecretsPanelProps {
  serverid: number;
  stackname: string;
}

export function SecretsPanel({ serverid, stackname }: SecretsPanelProps) {
  const query = useGetApiV1ServersServeridStacksStacknameSecrets(serverid, stackname);
  const secrets = query.data?.data.secrets ?? [];
  const invalidate = [
    getGetApiV1ServersServeridStacksStacknameSecretsQueryKey(serverid, stackname),
  ];

  const editor = useFormModal<typeof EMPTY_FORM, { name: string; mode: ValueMode }>({
    empty: EMPTY_FORM,
    toForm: (replacing) => ({ ...EMPTY_FORM, ...replacing }),
    save: ({ name, mode, value, settings }) =>
      mode === 'generate'
        ? postApiV1ServersServeridStacksStacknameSecretsNameGenerate(
            serverid,
            stackname,
            name,
            settings
          )
        : putApiV1ServersServeridStacksStacknameSecretsName(serverid, stackname, name, { value }),
    invalidate,
    failure: 'The secret could not be saved',
  });
  const deletion = useDeleteConfirm<Secret>({
    title: 'Delete Secret',
    message: (secret) =>
      `Delete the secret "${secret.name}" from this server? Running containers keep their copy until they are recreated; after that, services that reference it fail to start until it is set again.`,
    remove: (secret) =>
      deleteApiV1ServersServeridStacksStacknameSecretsName(serverid, stackname, secret.name),
    invalidate,
    failure: 'The secret could not be deleted',
  });

  const { form, editing } = editor;
  const generating = form.mode === 'generate';
  const mode = editor.field('mode');
  const settings = editor.field('settings');
  const settingsError = generating ? generateSettingsError(form.settings) : null;
  const nameTaken = !editing && secrets.some((secret) => secret.name === form.name);
  const nameError =
    form.name === ''
      ? null
      : nameTaken
        ? 'A secret with this name already exists. Use Set value or Generate on it to replace it.'
        : secretNameError(form.name);

  const dialogText = () => {
    if (!editing) {
      return {
        title: 'Add Secret',
        intro: 'The value is written on the server and can never be shown again.',
      };
    }
    if (editing.mode === 'generate') return { title: `Generate a new value for ${editing.name}` };
    return {
      title: `Set value of ${editing.name}`,
      intro:
        'The new value replaces the current one. Containers pick it up when they are recreated.',
    };
  };

  const actions = (secret: Secret) => (
    <div className="flex flex-wrap justify-end gap-2 lg:min-w-[16rem]">
      <Button
        icon={PencilSquareIcon}
        onClick={() => editor.openEdit({ name: secret.name, mode: 'enter' })}
        aria-label={`Set value of ${secret.name}`}
      >
        Set value
      </Button>
      <Button
        icon={ArrowPathIcon}
        onClick={() => editor.openEdit({ name: secret.name, mode: 'generate' })}
        aria-label={`Generate a new value for ${secret.name}`}
      >
        Generate
      </Button>
      <Button
        tone="danger"
        icon={TrashIcon}
        onClick={() => deletion.ask(secret)}
        aria-label={`Delete ${secret.name}`}
      >
        Delete
      </Button>
    </div>
  );

  const pathCell = (secret: Secret) => (
    <span className="inline-flex items-center gap-1 whitespace-normal">
      <span className={cn('font-mono text-xs break-all', theme.text.muted)}>{secret.path}</span>
      <CopyButton text={secret.path} label={`Copy the path of ${secret.name}`} />
    </span>
  );

  if (query.isLoading) {
    return <LoadingSpinner size="lg" text="Loading secrets..." />;
  }
  if (!query.data) {
    return (
      <EmptyState
        title="Secrets could not be loaded"
        description={messageFromApiError(query.error, 'The server did not answer.')}
        variant="error"
        action={{ label: 'Try Again', onClick: () => void query.refetch() }}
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
          <Button tone="primary" icon={PlusIcon} onClick={editor.openCreate}>
            Add Secret
          </Button>
        </div>

        {deletion.error && <Banner tone="danger">{deletion.error}</Banner>}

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

        <Banner tone="info">
          <h3 className="mb-2 font-medium">Using a secret in the compose file</h3>
          <p className="mb-2 text-xs">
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
        </Banner>
      </div>

      <FormModal
        {...editor.modal}
        {...dialogText()}
        invalid={nameError !== null || settingsError !== null}
        submitLabel={editing?.mode === 'generate' ? 'Generate' : 'Save'}
      >
        {editing?.mode === 'generate' && (
          <Banner tone="warning">
            The current value is lost. Services using it (for example a database password) must be
            updated to match.
          </Banner>
        )}
        {!editing && (
          <>
            <TextField
              label="Name"
              mono
              required
              placeholder="db_password"
              autoComplete="off"
              {...editor.field('name')}
              error={nameError ?? undefined}
            />
            <fieldset>
              <legend className={theme.forms.label}>Value</legend>
              {VALUE_MODES.map(([value, label]) => (
                <label
                  key={value}
                  className={cn(
                    'flex min-h-[44px] items-center gap-2 text-sm',
                    theme.text.standard
                  )}
                >
                  <input
                    type="radio"
                    name="secret-value-mode"
                    checked={mode.value === value}
                    onChange={() => mode.onChange(value)}
                    className={theme.forms.checkbox}
                  />
                  {label}
                </label>
              ))}
            </fieldset>
          </>
        )}
        {generating ? (
          <GenerateSettingsFields value={settings.value} onChange={settings.onChange} />
        ) : (
          <TextField
            label={editing ? 'New value' : 'Secret value'}
            type="password"
            autoComplete="new-password"
            required
            {...editor.field('value')}
          />
        )}
        {settingsError && <p className={cn('text-sm', theme.text.danger)}>{settingsError}</p>}
      </FormModal>

      <ConfirmationModal {...deletion.dialog} />
    </div>
  );
}
