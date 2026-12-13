import React, { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { cn } from '../../../../shared/utils/cn';
import { theme } from '../../../../shared/theme';
import { Table } from '../../../../shared/components/Table';
import { Modal } from '../../../../shared/components/Modal';
import { ConfirmationModal } from '../../../../shared/components/ConfirmationModal';
import { LoadingSpinner } from '../../../../shared/components/LoadingSpinner';
import { useDocumentTitle } from '../../../../shared/hooks/useDocumentTitle';
import { formatDate } from '../../../../shared/utils/formatters';
import { messageFromApiError } from '../../../../shared/utils/api-errors';
import {
  BellAlertIcon,
  PaperAirplaneIcon,
  PencilSquareIcon,
  PlusIcon,
  TrashIcon,
} from '@heroicons/react/24/outline';
import {
  getGetApiV1AdminNotificationDestinationsQueryKey,
  getGetApiV1NotificationDestinationsQueryKey,
  useDeleteApiV1AdminNotificationDestinationsId,
  useGetApiV1AdminNotificationDestinations,
  usePostApiV1AdminNotificationDestinations,
  usePostApiV1AdminNotificationDestinationsIdTest,
  usePutApiV1AdminNotificationDestinationsId,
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

interface TestResult {
  name: string;
  sent: boolean;
  reason: string;
}

export default function Notifications() {
  useDocumentTitle('Notifications');
  const queryClient = useQueryClient();

  const { data: destinationsResponse, isLoading } = useGetApiV1AdminNotificationDestinations();
  const destinations = destinationsResponse?.data ?? [];
  const { data: jobsResponse } = useGetApiV1Schedules();
  const jobs = jobsResponse?.data ?? [];

  const [editing, setEditing] = useState<DestinationInfo | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState<DestinationForm>(emptyForm);
  const [formError, setFormError] = useState<string | null>(null);
  const [toDelete, setToDelete] = useState<DestinationInfo | null>(null);
  const [pageError, setPageError] = useState<string | null>(null);
  const [testResult, setTestResult] = useState<TestResult | null>(null);
  const [testingId, setTestingId] = useState<number | null>(null);

  const createMutation = usePostApiV1AdminNotificationDestinations();
  const updateMutation = usePutApiV1AdminNotificationDestinationsId();
  const deleteMutation = useDeleteApiV1AdminNotificationDestinationsId();
  const testMutation = usePostApiV1AdminNotificationDestinationsIdTest();
  const isSaving = createMutation.isPending || updateMutation.isPending;

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: getGetApiV1AdminNotificationDestinationsQueryKey() });
    queryClient.invalidateQueries({ queryKey: getGetApiV1NotificationDestinationsQueryKey() });
    queryClient.invalidateQueries({ queryKey: getGetApiV1SchedulesQueryKey() });
  };

  const jobsUsing = (destination: DestinationInfo) =>
    jobs.filter((job) => job.destinations.some((d) => d.id === destination.id));

  const openCreate = () => {
    setEditing(null);
    setForm(emptyForm);
    setFormError(null);
    setShowForm(true);
  };

  const openEdit = (destination: DestinationInfo) => {
    setEditing(destination);
    setForm({
      name: destination.name,
      kind: destination.kind === 'webhook' ? 'webhook' : 'email',
      emailAddresses: destination.email_addresses.join('\n'),
      webhookUrl: '',
    });
    setFormError(null);
    setShowForm(true);
  };

  const closeForm = () => {
    setShowForm(false);
    setEditing(null);
    setForm(emptyForm);
    setFormError(null);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const data = {
      name: form.name.trim(),
      kind: form.kind,
      email_addresses: form.kind === 'email' ? addressesFromText(form.emailAddresses) : [],
      webhook_url: form.kind === 'webhook' ? form.webhookUrl.trim() : '',
    };
    const options = {
      onSuccess: () => {
        closeForm();
        invalidate();
      },
      onError: (error: unknown) =>
        setFormError(messageFromApiError(error, 'Failed to save the destination')),
    };
    if (editing) updateMutation.mutate({ id: editing.id, data }, options);
    else createMutation.mutate({ data }, options);
  };

  const confirmDelete = () => {
    if (!toDelete) return;
    setPageError(null);
    deleteMutation.mutate(
      { id: toDelete.id },
      {
        onSuccess: () => {
          invalidate();
          setToDelete(null);
        },
        onError: (error) => {
          setPageError(messageFromApiError(error, 'Failed to delete the destination'));
          setToDelete(null);
        },
      }
    );
  };

  const sendTest = (destination: DestinationInfo) => {
    setTestResult(null);
    setPageError(null);
    setTestingId(destination.id);
    testMutation.mutate(
      { id: destination.id },
      {
        onSuccess: (response) =>
          setTestResult({
            name: destination.name,
            sent: response.data.state === 'sent',
            reason: response.data.reason,
          }),
        onError: (error) =>
          setPageError(messageFromApiError(error, 'Failed to send the test notification')),
        onSettled: () => setTestingId(null),
      }
    );
  };

  const target = (destination: DestinationInfo) =>
    destination.kind === 'webhook'
      ? 'Webhook (URL hidden)'
      : destination.email_addresses.join(', ');

  const actions = (destination: DestinationInfo) => (
    <div className="flex flex-wrap items-center justify-end gap-2">
      <button
        type="button"
        onClick={() => sendTest(destination)}
        disabled={testingId !== null}
        aria-label={`Send a test notification to ${destination.name}`}
        className={cn('inline-flex min-h-[44px] items-center text-sm', theme.buttons.secondary)}
      >
        <PaperAirplaneIcon className="h-4 w-4 mr-1.5" />
        {testingId === destination.id ? 'Sending...' : 'Test'}
      </button>
      <button
        type="button"
        onClick={() => openEdit(destination)}
        aria-label={`Edit ${destination.name}`}
        className={cn('inline-flex min-h-[44px] items-center text-sm', theme.buttons.secondary)}
      >
        <PencilSquareIcon className="h-4 w-4 mr-1.5" />
        Edit
      </button>
      <button
        type="button"
        onClick={() => setToDelete(destination)}
        aria-label={`Delete ${destination.name}`}
        className={cn('inline-flex min-h-[44px] items-center text-sm', theme.buttons.danger)}
      >
        <TrashIcon className="h-4 w-4 mr-1.5" />
        Delete
      </button>
    </div>
  );

  if (isLoading) {
    return <LoadingSpinner size="lg" text="Loading notification destinations..." fullScreen />;
  }

  const deleteJobs = toDelete ? jobsUsing(toDelete) : [];
  const deleteMessage = toDelete
    ? `Are you sure you want to delete "${toDelete.name}"? ` +
      (deleteJobs.length > 0
        ? `It is removed from ${deleteJobs.length === 1 ? 'this job, which stops' : 'these jobs, which stop'} notifying it: ${deleteJobs
            .map((job) => job.name)
            .join(', ')}. `
        : 'No scheduled job uses it. ') +
      'Past runs keep their record of what was sent.'
    : '';

  return (
    <div className="h-full overflow-auto">
      <div className="px-4 py-6 sm:px-6 lg:px-8">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <h1 className={cn('text-2xl font-bold sm:text-3xl', theme.text.strong)}>Notifications</h1>
          <button
            type="button"
            onClick={openCreate}
            className={cn('inline-flex items-center', theme.buttons.primary)}
          >
            <PlusIcon className="h-5 w-5 mr-2" />
            Create Destination
          </button>
        </div>

        <p className={cn('mb-4 text-sm', theme.text.muted)}>
          Scheduled jobs notify the destinations chosen in each job when a run does not succeed, or
          after every run. Email uses the server&apos;s mail settings; a webhook receives a JSON
          POST. Notifications never contain command output.
        </p>

        {pageError && (
          <div
            className={cn(
              'mb-4 p-4 rounded-md border',
              theme.intent.danger.surface,
              theme.intent.danger.border
            )}
          >
            <p className={cn('text-sm', theme.intent.danger.textStrong)}>{pageError}</p>
          </div>
        )}

        {testResult && (
          <div
            role="status"
            className={cn(
              'mb-4 p-4 rounded-md border',
              testResult.sent ? theme.intent.success.surface : theme.intent.danger.surface,
              testResult.sent ? theme.intent.success.border : theme.intent.danger.border
            )}
          >
            <p
              className={cn(
                'text-sm',
                testResult.sent ? theme.intent.success.textStrong : theme.intent.danger.textStrong
              )}
            >
              {testResult.sent
                ? `Test notification sent to ${testResult.name}.`
                : `The test notification to ${testResult.name} was not sent: ${testResult.reason}.`}
            </p>
          </div>
        )}

        <div className={theme.table.panel}>
          <Table<DestinationInfo>
            data={destinations}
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
                sortValue: (destination) => jobsUsing(destination).length,
                render: (destination) => (
                  <span className={cn('text-sm', theme.text.muted)}>
                    {jobsUsing(destination).length}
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
                    Used by {jobsUsing(destination).length} jobs · Changed{' '}
                    {formatDate(destination.updated_at)}
                  </p>
                </div>
                {actions(destination)}
              </div>
            )}
          />
        </div>
      </div>

      <Modal
        isOpen={showForm}
        onClose={closeForm}
        title={editing ? `Edit ${editing.name}` : 'Create Destination'}
        size="md"
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <p className={cn('text-sm', theme.text.muted)}>
            Name the destination after who it reaches, so job owners can pick it without seeing the
            addresses.
          </p>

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

          <div>
            <label htmlFor="destination-name" className={theme.forms.label}>
              Name
            </label>
            <input
              type="text"
              id="destination-name"
              required
              maxLength={100}
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              className={cn('mt-1', theme.forms.input)}
            />
          </div>

          {!editing && (
            <fieldset>
              <legend className={theme.forms.label}>Kind</legend>
              <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1">
                {(['email', 'webhook'] as const).map((kind) => (
                  <label
                    key={kind}
                    className={cn('inline-flex items-center gap-2 text-sm', theme.text.standard)}
                  >
                    <input
                      type="radio"
                      name="destination-kind"
                      checked={form.kind === kind}
                      onChange={() => setForm({ ...form, kind })}
                    />
                    {kind === 'email' ? 'Email' : 'Webhook'}
                  </label>
                ))}
              </div>
            </fieldset>
          )}

          {form.kind === 'email' ? (
            <div>
              <label htmlFor="destination-emails" className={theme.forms.label}>
                Email addresses
              </label>
              <textarea
                id="destination-emails"
                rows={3}
                value={form.emailAddresses}
                onChange={(e) => setForm({ ...form, emailAddresses: e.target.value })}
                className={cn('mt-1', theme.forms.textarea)}
              />
              <p className={cn('mt-1 text-xs', theme.text.subtle)}>
                One address per line, up to 10.
              </p>
            </div>
          ) : (
            <div>
              <label htmlFor="destination-webhook" className={theme.forms.label}>
                Webhook URL
              </label>
              <input
                type="url"
                id="destination-webhook"
                required={!editing}
                value={form.webhookUrl}
                placeholder={editing ? 'Leave blank to keep the stored URL' : 'https://'}
                onChange={(e) => setForm({ ...form, webhookUrl: e.target.value })}
                className={cn('mt-1 font-mono text-sm', theme.forms.input)}
              />
              <p className={cn('mt-1 text-xs', theme.text.subtle)}>
                The URL is stored encrypted and never shown again. Redirects are not followed.
              </p>
            </div>
          )}

          <div className="flex justify-end gap-3 pt-2">
            <button type="button" onClick={closeForm} className={theme.buttons.secondary}>
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className={cn(theme.buttons.primary, isSaving && 'disabled:opacity-50')}
            >
              {isSaving ? 'Saving...' : editing ? 'Save' : 'Create Destination'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmationModal
        isOpen={toDelete !== null}
        onClose={() => setToDelete(null)}
        onConfirm={confirmDelete}
        title="Delete Destination"
        message={deleteMessage}
        confirmText="Delete"
        variant="danger"
        isLoading={deleteMutation.isPending}
      />
    </div>
  );
}
