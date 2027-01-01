import { useParams } from '@tanstack/react-router';
import { ArrowPathIcon, KeyIcon } from '@heroicons/react/24/outline';
import { ServerNavigation } from '../../../shared/layout/ServerNavigation';
import { AdminPage } from '../../../shared/components/AdminPage';
import { Breadcrumb } from '../../../shared/components/Breadcrumb';
import { Button } from '../../../shared/components/Button';
import { ConfirmationModal } from '../../../shared/components/ConfirmationModal';
import { FormModal } from '../../../shared/components/FormModal';
import { Table } from '../../../shared/components/Table';
import { TextField } from '../../../shared/components/TextField';
import { useDeleteConfirm } from '../../../shared/hooks/useDeleteConfirm';
import { useFormModal } from '../../../shared/hooks/useFormModal';
import { deleteAction, editAction } from '../../../shared/utils/rowActions';
import { useGetApiV1ServersServerid } from '../../../api/generated/servers/servers';
import {
  useGetApiV1ServersServeridRegistries,
  postApiV1ServersServeridRegistries,
  putApiV1ServersServeridRegistriesId,
  deleteApiV1ServersServeridRegistriesId,
  getGetApiV1ServersServeridRegistriesQueryKey,
} from '../../../api/generated/registries/registries';
import type { RegistryCredentialInfo } from '../../../api/generated/models';

const EMPTY_FORM = {
  stack_pattern: '*',
  registry_url: '',
  image_pattern: '',
  username: '',
  password: '',
};

export default function Registries() {
  const params = useParams({ strict: false }) as { serverid?: string };
  const serverid = Number(params.serverid);
  const enabled = Number.isFinite(serverid) && serverid > 0;

  const { data: serverResponse } = useGetApiV1ServersServerid(serverid, { query: { enabled } });
  const serverName = serverResponse?.data?.server?.name;
  const credentialsQuery = useGetApiV1ServersServeridRegistries(serverid, { query: { enabled } });
  const invalidate = [getGetApiV1ServersServeridRegistriesQueryKey(serverid)];

  const editor = useFormModal<typeof EMPTY_FORM, RegistryCredentialInfo>({
    empty: EMPTY_FORM,
    toForm: ({ stack_pattern, registry_url, image_pattern, username }) => ({
      stack_pattern,
      registry_url,
      image_pattern: image_pattern ?? '',
      username,
      password: '',
    }),
    save: (form, editing) =>
      editing
        ? putApiV1ServersServeridRegistriesId(serverid, editing.id, form)
        : postApiV1ServersServeridRegistries(serverid, form),
    invalidate,
    failure: 'Failed to save the credential',
  });
  const deletion = useDeleteConfirm<RegistryCredentialInfo>({
    title: 'Delete Registry Credential',
    message: (credential) =>
      `Are you sure you want to delete the credential for ${credential.registry_url}? Stacks matching "${credential.stack_pattern}" stop using it to pull images.`,
    remove: (credential) => deleteApiV1ServersServeridRegistriesId(serverid, credential.id),
    invalidate,
    failure: 'Failed to delete the credential',
  });

  return (
    <div className="flex h-full flex-col">
      <div className="px-4 pt-4 sm:px-6 lg:px-8">
        <Breadcrumb
          items={[
            { label: serverName ?? 'Server', href: `/servers/${serverid}/stacks` },
            { label: 'Registry Credentials' },
          ]}
        />
      </div>
      <ServerNavigation serverId={serverid} />
      <div className="min-h-0 flex-1">
        <AdminPage
          title={serverName ? `Registry Credentials - ${serverName}` : 'Registry Credentials'}
          description="Credentials this server uses to pull images from private registries."
          action={{ label: 'Add Credential', onClick: editor.openCreate }}
          extraActions={
            <Button
              icon={ArrowPathIcon}
              pending={credentialsQuery.isFetching}
              pendingLabel="Refreshing..."
              onClick={() => void credentialsQuery.refetch()}
            >
              Refresh
            </Button>
          }
          query={credentialsQuery}
          error={deletion.error}
        >
          <Table<RegistryCredentialInfo>
            data={credentialsQuery.data?.data?.credentials ?? []}
            keyExtractor={(credential) => credential.id.toString()}
            emptyMessage="No credentials configured"
            emptyIcon={KeyIcon}
            defaultSortKey="Registry"
            searchPlaceholder="Search credentials"
            columns={[
              { header: 'Registry', value: (credential) => credential.registry_url },
              { header: 'Username', value: (credential) => credential.username },
              { header: 'Stacks', mono: true, value: (credential) => credential.stack_pattern },
              {
                header: 'Images',
                mono: true,
                value: (credential) => credential.image_pattern || 'Any',
              },
            ]}
            actions={(credential) => [
              editAction(() => editor.openEdit(credential)),
              deleteAction(() => deletion.ask(credential)),
            ]}
          />
        </AdminPage>
      </div>

      <FormModal
        {...editor.modal}
        title={editor.editing ? `Edit ${editor.editing.registry_url}` : 'Add Credential'}
        size="lg"
        submitLabel={editor.editing ? 'Save Changes' : 'Add Credential'}
      >
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <TextField
            label="Registry URL"
            mono
            required
            placeholder="ghcr.io or registry.company.com"
            hint="The registry's hostname, such as ghcr.io or docker.io."
            {...editor.field('registry_url')}
          />
          <TextField
            label="Stack Pattern"
            mono
            required
            hint={'Stacks that may use it: "*" for all, or a pattern such as "*dev*".'}
            {...editor.field('stack_pattern')}
          />
          <TextField label="Username" required {...editor.field('username')} />
          <TextField
            label="Password or Token"
            type="password"
            autoComplete="new-password"
            required={!editor.editing}
            hint={editor.editing ? 'Leave blank to keep the stored password.' : undefined}
            {...editor.field('password')}
          />
        </div>
        <TextField
          label="Image Pattern (optional)"
          mono
          placeholder="ghcr.io/myorg/*"
          hint="Images this credential is used for; * matches anything, including /. Leave empty for every image on the registry that no other credential covers."
          {...editor.field('image_pattern')}
        />
      </FormModal>

      <ConfirmationModal {...deletion.dialog} />
    </div>
  );
}
