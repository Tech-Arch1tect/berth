import { cn } from '../../../../shared/utils/cn';
import { theme } from '../../../../shared/theme';
import { AdminPage } from '../../../../shared/components/AdminPage';
import { Button } from '../../../../shared/components/Button';
import { ConfirmationModal } from '../../../../shared/components/ConfirmationModal';
import { FormModal } from '../../../../shared/components/FormModal';
import { Table } from '../../../../shared/components/Table';
import { TextField } from '../../../../shared/components/TextField';
import { useDeleteConfirm } from '../../../../shared/hooks/useDeleteConfirm';
import { useFormModal } from '../../../../shared/hooks/useFormModal';
import { PencilSquareIcon, TrashIcon, ArchiveBoxIcon } from '@heroicons/react/24/outline';
import {
  getGetApiV1AdminS3BucketsQueryKey,
  deleteApiV1AdminS3BucketsId,
  useGetApiV1AdminS3Buckets,
  postApiV1AdminS3Buckets,
  putApiV1AdminS3BucketsId,
} from '../../../../api/generated/s3-buckets/s3-buckets';
import type { BucketResponse } from '../../../../api/generated/models';

const EMPTY_FORM = {
  label: '',
  endpoint: '',
  region: 'us-east-1',
  bucket_name: '',
  access_key_id: '',
  secret_access_key: '',
};

export default function S3Buckets() {
  const bucketsQuery = useGetApiV1AdminS3Buckets();
  const invalidate = [getGetApiV1AdminS3BucketsQueryKey()];

  const editor = useFormModal<typeof EMPTY_FORM, BucketResponse>({
    empty: EMPTY_FORM,
    toForm: ({ label, endpoint, region, bucket_name, access_key_id }) => ({
      label,
      endpoint,
      region,
      bucket_name,
      access_key_id,
      secret_access_key: '',
    }),
    save: (form, editing) =>
      editing ? putApiV1AdminS3BucketsId(editing.id, form) : postApiV1AdminS3Buckets(form),
    invalidate,
    failure: 'Failed to save the bucket',
  });
  const deletion = useDeleteConfirm<BucketResponse>({
    title: 'Delete Bucket',
    message: (bucket) =>
      `Are you sure you want to delete the configuration for "${bucket.label}"? The bucket and its contents in S3 are not touched; only the stored credentials and settings are removed.`,
    remove: (bucket) => deleteApiV1AdminS3BucketsId(bucket.id),
    invalidate,
    failure: 'Failed to delete the bucket',
  });

  const bucketActions = (bucket: BucketResponse) => (
    <div className="flex items-center justify-end gap-2">
      <Button
        icon={PencilSquareIcon}
        onClick={() => editor.openEdit(bucket)}
        aria-label={`Edit ${bucket.label}`}
      >
        Edit
      </Button>
      <Button
        tone="danger"
        icon={TrashIcon}
        onClick={() => deletion.ask(bucket)}
        aria-label={`Delete ${bucket.label}`}
      >
        Delete
      </Button>
    </div>
  );

  return (
    <>
      <AdminPage
        title="S3 Buckets"
        action={{ label: 'Create Bucket', onClick: editor.openCreate }}
        query={bucketsQuery}
        error={deletion.error}
      >
        <div className={theme.table.panel}>
          <Table<BucketResponse>
            data={bucketsQuery.data?.data ?? []}
            keyExtractor={(bucket) => bucket.id.toString()}
            emptyMessage="No S3 buckets configured"
            emptyIcon={<ArchiveBoxIcon className={cn('h-12 w-12 mx-auto', theme.text.info)} />}
            defaultSortKey="label"
            searchValue={(bucket) => `${bucket.label} ${bucket.endpoint} ${bucket.bucket_name}`}
            searchPlaceholder="Search buckets by label, endpoint or bucket name"
            columns={[
              {
                key: 'label',
                header: 'Label',
                sortValue: (bucket) => bucket.label,
                render: (bucket) => (
                  <span className={cn('text-sm font-medium', theme.text.strong)}>
                    {bucket.label}
                  </span>
                ),
              },
              {
                key: 'endpoint',
                header: 'Endpoint',
                sortValue: (bucket) => bucket.endpoint,
                render: (bucket) => (
                  <span className={cn('font-mono text-xs', theme.text.muted)}>
                    {bucket.endpoint}
                  </span>
                ),
              },
              {
                key: 'bucket_name',
                header: 'Bucket',
                sortValue: (bucket) => bucket.bucket_name,
                render: (bucket) => (
                  <span className={cn('font-mono text-xs', theme.text.muted)}>
                    {bucket.bucket_name}
                  </span>
                ),
              },
              {
                key: 'region',
                header: 'Region',
                sortValue: (bucket) => bucket.region,
                render: (bucket) => (
                  <span className={cn('text-sm', theme.text.muted)}>{bucket.region}</span>
                ),
              },
              {
                key: 'access_key_id',
                header: 'Access Key',
                sortValue: (bucket) => bucket.access_key_id,
                render: (bucket) => (
                  <span className={cn('font-mono text-xs', theme.text.muted)}>
                    {bucket.access_key_id}
                  </span>
                ),
              },
              {
                key: 'actions',
                header: '',
                className: 'text-right',
                render: bucketActions,
              },
            ]}
            renderCard={(bucket) => (
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className={cn('text-sm font-medium', theme.text.strong)}>{bucket.label}</p>
                    <p className={cn('truncate font-mono text-xs', theme.text.muted)}>
                      {bucket.endpoint}/{bucket.bucket_name}
                    </p>
                  </div>
                  {bucketActions(bucket)}
                </div>
                <p className={cn('text-xs', theme.text.subtle)}>
                  Region {bucket.region} · Access key {bucket.access_key_id}
                </p>
              </div>
            )}
          />
        </div>
      </AdminPage>

      <FormModal
        {...editor.modal}
        title={editor.editing ? `Edit ${editor.editing.label}` : 'Create Bucket'}
        intro={
          editor.editing
            ? 'Update the stored settings and credentials for this bucket.'
            : 'Add an S3-compatible bucket that servers can store their backups in. Credentials are encrypted on the berth server and sent to agents with backup requests.'
        }
        submitLabel={editor.editing ? 'Save Changes' : 'Create Bucket'}
      >
        <TextField label="Label" required {...editor.field('label')} />
        <TextField label="Endpoint" mono required {...editor.field('endpoint')} />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <TextField label="Bucket Name" mono required {...editor.field('bucket_name')} />
          <TextField label="Region" mono required {...editor.field('region')} />
        </div>
        <TextField label="Access Key ID" mono required {...editor.field('access_key_id')} />
        <TextField
          label="Secret Access Key"
          type="password"
          autoComplete="new-password"
          mono
          required={!editor.editing}
          hint={editor.editing ? 'Leave blank to keep the stored secret access key.' : undefined}
          {...editor.field('secret_access_key')}
        />
      </FormModal>

      <ConfirmationModal {...deletion.dialog} />
    </>
  );
}
