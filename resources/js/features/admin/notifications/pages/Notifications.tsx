import { useMutation } from '@tanstack/react-query';
import { cn } from '../../../../shared/utils/cn';
import { theme } from '../../../../shared/theme';
import { AdminPage } from '../../../../shared/components/AdminPage';
import { Banner } from '../../../../shared/components/Banner';
import { Button } from '../../../../shared/components/Button';
import { ConfirmationModal } from '../../../../shared/components/ConfirmationModal';
import { FormModal } from '../../../../shared/components/FormModal';
import { Table } from '../../../../shared/components/Table';
import { TextAreaField, TextField } from '../../../../shared/components/TextField';
import { useDeleteConfirm } from '../../../../shared/hooks/useDeleteConfirm';
import { useFormModal } from '../../../../shared/hooks/useFormModal';
import { formatDate } from '../../../../shared/utils/formatters';
import { messageFromApiError } from '../../../../shared/utils/api-errors';
import {
  BellAlertIcon,
  PaperAirplaneIcon,
  PencilSquareIcon,
  TrashIcon,
} from '@heroicons/react/24/outline';
import {
  getGetApiV1AdminNotificationDestinationsQueryKey,
  getGetApiV1NotificationDestinationsQueryKey,
  deleteApiV1AdminNotificationDestinationsId,
  useGetApiV1AdminNotificationDestinations,
  postApiV1AdminNotificationDestinations,
  postApiV1AdminNotificationDestinationsIdTest,
  putApiV1AdminNotificationDestinationsId,
} from '../../../../api/generated/notifications/notifications';
import {
  getGetApiV1SchedulesQueryKey,
  useGetApiV1Schedules,
} from '../../../../api/generated/schedules/schedules';
import type { DestinationInfo } from '../../../../api/generated/models';

type Kind = 'email' | 'webhook';

interface DestinationForm {
  name: string;
  kind: Kind;
  emailAddresses: string;
  webhookUrl: string;
}

const emptyForm: DestinationForm = { name: '', kind: 'email', emailAddresses: '', webhookUrl: '' };

function addressesFromText(text: string): string[] {
  return text
    .split(/[\n,]/)
    .map((address) => address.trim())
    .filter((address) => address !== '');
}

export default function Notifications() {
  const destinationsQuery = useGetApiV1AdminNotificationDestinations();
  const { data: jobsResponse } = useGetApiV1Schedules();
  const invalidate = [
    getGetApiV1AdminNotificationDestinationsQueryKey(),
    getGetApiV1NotificationDestinationsQueryKey(),
    getGetApiV1SchedulesQueryKey(),
  ];

  const jobsUsing = (destination: DestinationInfo) =>
    jobsResponse?.data.filter((job) => job.destinations.some((d) => d.id === destination.id));

  const deleteConsequence = (destination: DestinationInfo) => {
    const jobs = jobsUsing(destination);
    if (!jobs) {
      return 'The scheduled jobs could not be checked; any that use it stop notifying it.';
    }
    if (jobs.length === 0) return 'No scheduled job uses it.';
    const names = jobs.map((job) => job.name).join(', ');
    return `It is removed from ${jobs.length === 1 ? 'this job, which stops' : 'these jobs, which stop'} notifying it: ${names}.`;
  };

  const editor = useFormModal<DestinationForm, DestinationInfo>({
    empty: emptyForm,
    toForm: (destination) => ({
      name: destination.name,
      kind: destination.kind === 'webhook' ? 'webhook' : 'email',
      emailAddresses: destination.email_addresses.join('\n'),
      webhookUrl: '',
    }),
    save: (form, editing) => {
      const data = {
        name: form.name.trim(),
        kind: form.kind,
        email_addresses: form.kind === 'email' ? addressesFromText(form.emailAddresses) : [],
        webhook_url: form.kind === 'webhook' ? form.webhookUrl.trim() : '',
      };
      return editing
        ? putApiV1AdminNotificationDestinationsId(editing.id, data)
        : postApiV1AdminNotificationDestinations(data);
    },
    invalidate,
    failure: 'Failed to save the destination',
  });
  const deletion = useDeleteConfirm<DestinationInfo>({
    title: 'Delete Destination',
    message: (destination) =>
      `Are you sure you want to delete "${destination.name}"? ${deleteConsequence(destination)} Past runs keep their record of what was sent.`,
    remove: (destination) => deleteApiV1AdminNotificationDestinationsId(destination.id),
    invalidate,
    failure: 'Failed to delete the destination',
  });
  const test = useMutation({
    mutationFn: (destination: DestinationInfo) =>
      postApiV1AdminNotificationDestinationsIdTest(destination.id),
  });
  const kind = editor.field('kind');

  const target = (destination: DestinationInfo) =>
    destination.kind === 'webhook'
      ? 'Webhook (URL hidden)'
      : destination.email_addresses.join(', ');

  const actions = (destination: DestinationInfo) => (
    <div className="flex flex-wrap items-center justify-end gap-2">
      <Button
        icon={PaperAirplaneIcon}
        onClick={() => test.mutate(destination)}
        disabled={test.isPending}
        pending={test.isPending && test.variables.id === destination.id}
        pendingLabel="Sending..."
        aria-label={`Send a test notification to ${destination.name}`}
      >
        Test
      </Button>
      <Button
        icon={PencilSquareIcon}
        onClick={() => editor.openEdit(destination)}
        aria-label={`Edit ${destination.name}`}
      >
        Edit
      </Button>
      <Button
        tone="danger"
        icon={TrashIcon}
        onClick={() => {
          test.reset();
          deletion.ask(destination);
        }}
        aria-label={`Delete ${destination.name}`}
      >
        Delete
      </Button>
    </div>
  );

  return (
    <>
      <AdminPage
        title="Notifications"
        description="Scheduled jobs notify the destinations chosen in each job when a run does not succeed, or after every run. Email uses the server's mail settings; a webhook receives a JSON POST. Notifications never contain command output."
        action={{ label: 'Create Destination', onClick: editor.openCreate }}
        query={destinationsQuery}
        error={
          test.error
            ? messageFromApiError(test.error, 'Failed to send the test notification')
            : deletion.error
        }
      >
        {test.data &&
          (test.data.data.state === 'sent' ? (
            <Banner tone="success" className="mb-4">
              {`Test notification sent to ${test.variables.name}.`}
            </Banner>
          ) : (
            <Banner tone="danger" className="mb-4">
              {`The test notification to ${test.variables.name} was not sent: ${test.data.data.reason}.`}
            </Banner>
          ))}

        <div className={theme.table.panel}>
          <Table<DestinationInfo>
            data={destinationsQuery.data?.data ?? []}
            keyExtractor={(destination) => destination.id.toString()}
            emptyMessage="No notification destinations"
            emptyIcon={<BellAlertIcon className={cn('h-12 w-12 mx-auto', theme.text.info)} />}
            defaultSortKey="name"
            searchValue={(destination) =>
              `${destination.name} ${destination.kind} ${destination.email_addresses.join(' ')}`
            }
            searchPlaceholder="Search destinations by name or address"
            columns={[
              {
                key: 'name',
                header: 'Name',
                sortValue: (destination) => destination.name,
                render: (destination) => (
                  <span className={cn('text-sm font-medium', theme.text.strong)}>
                    {destination.name}
                  </span>
                ),
              },
              {
                key: 'target',
                header: 'Sends to',
                sortValue: (destination) => target(destination),
                render: (destination) => (
                  <span className={cn('text-sm', theme.text.muted)}>{target(destination)}</span>
                ),
              },
              {
                key: 'jobs',
                header: 'Jobs',
                sortValue: (destination) => jobsUsing(destination)?.length ?? 0,
                render: (destination) => (
                  <span className={cn('text-sm', theme.text.muted)}>
                    {jobsUsing(destination)?.length ?? 'n/a'}
                  </span>
                ),
              },
              {
                key: 'updated_at',
                header: 'Changed',
                sortValue: (destination) => destination.updated_at,
                render: (destination) => (
                  <span className={cn('text-sm', theme.text.muted)}>
                    {formatDate(destination.updated_at)}
                  </span>
                ),
              },
              {
                key: 'actions',
                header: '',
                className: 'text-right',
                render: actions,
              },
            ]}
            renderCard={(destination) => (
              <div className="space-y-2">
                <div className="min-w-0">
                  <p className={cn('text-sm font-medium', theme.text.strong)}>{destination.name}</p>
                  <p className={cn('break-words text-xs', theme.text.muted)}>
                    {target(destination)}
                  </p>
                  <p className={cn('text-xs', theme.text.subtle)}>
                    Jobs using it: {jobsUsing(destination)?.length ?? 'n/a'} · Changed{' '}
                    {formatDate(destination.updated_at)}
                  </p>
                </div>
                {actions(destination)}
              </div>
            )}
          />
        </div>
      </AdminPage>

      <FormModal
        {...editor.modal}
        title={editor.editing ? `Edit ${editor.editing.name}` : 'Create Destination'}
        intro="Name the destination after who it reaches, so job owners can pick it without seeing the addresses."
        submitLabel={editor.editing ? 'Save' : 'Create Destination'}
      >
        <TextField label="Name" required maxLength={100} {...editor.field('name')} />

        {!editor.editing && (
          <fieldset>
            <legend className={theme.forms.label}>Kind</legend>
            <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1">
              {(['email', 'webhook'] as const).map((option) => (
                <label
                  key={option}
                  className={cn('inline-flex items-center gap-2 text-sm', theme.text.standard)}
                >
                  <input
                    type="radio"
                    name="destination-kind"
                    checked={kind.value === option}
                    onChange={() => kind.onChange(option)}
                  />
                  {option === 'email' ? 'Email' : 'Webhook'}
                </label>
              ))}
            </div>
          </fieldset>
        )}

        {kind.value === 'email' ? (
          <TextAreaField
            label="Email addresses"
            hint="One address per line, up to 10."
            {...editor.field('emailAddresses')}
          />
        ) : (
          <TextField
            label="Webhook URL"
            type="url"
            mono
            required={!editor.editing}
            placeholder={editor.editing ? 'Leave blank to keep the stored URL' : 'https://'}
            hint="The URL is stored encrypted and never shown again. Redirects are not followed."
            {...editor.field('webhookUrl')}
          />
        )}
      </FormModal>

      <ConfirmationModal {...deletion.dialog} />
    </>
  );
}
