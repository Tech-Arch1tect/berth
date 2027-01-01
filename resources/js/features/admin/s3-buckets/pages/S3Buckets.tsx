import { AdminPage } from '../../../../shared/components/AdminPage';
import { ConfirmationModal } from '../../../../shared/components/ConfirmationModal';
import { FormModal } from '../../../../shared/components/FormModal';
import { Table } from '../../../../shared/components/Table';
import { TextField } from '../../../../shared/components/TextField';
import { useDeleteConfirm } from '../../../../shared/hooks/useDeleteConfirm';
import { useFormModal } from '../../../../shared/hooks/useFormModal';
import { deleteAction, editAction } from '../../../../shared/utils/rowActions';
import { ArchiveBoxIcon } from '@heroicons/react/24/outline';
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

  return (
    <>
      <AdminPage
        title="S3 Buckets"
        action={{ label: 'Create Bucket', onClick: editor.openCreate }}
        query={bucketsQuery}
        error={deletion.error}
      >
        <Table<BucketResponse>
          data={bucketsQuery.data?.data ?? []}
          keyExtractor={(bucket) => bucket.id.toString()}
          emptyMessage="No S3 buckets configured"
          emptyIcon={ArchiveBoxIcon}
          defaultSortKey="Label"
          searchPlaceholder="Search buckets"
          columns={[
            { header: 'Label', value: (bucket) => bucket.label },
            { header: 'Endpoint', mono: true, value: (bucket) => bucket.endpoint },
            { header: 'Bucket', mono: true, value: (bucket) => bucket.bucket_name },
            { header: 'Region', value: (bucket) => bucket.region },
            { header: 'Access Key', mono: true, value: (bucket) => bucket.access_key_id },
          ]}
          actions={(bucket) => [
            editAction(() => editor.openEdit(bucket)),
            deleteAction(() => deletion.ask(bucket)),
          ]}
        />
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
