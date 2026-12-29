import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import {
  renderWithApi,
  serverError,
  type ApiRoutes,
} from '../../../../shared/testing/renderWithApi';
import S3Buckets from './S3Buckets';

const LIST = 'GET /api/v1/admin/s3-buckets';

const bucket = {
  id: 7,
  label: 'garage',
  endpoint: 'https://s3.example',
  region: 'garage',
  bucket_name: 'backups',
  access_key_id: 'AKIA1',
};

const listing = (...buckets: (typeof bucket)[]) => ({ body: { success: true, data: buckets } });

const open = async (routes: ApiRoutes = {}) => {
  const page = renderWithApi(<S3Buckets />, { [LIST]: listing(bucket), ...routes });
  await screen.findByText('garage', { selector: 'span.font-medium' });
  return page;
};

const field = (label: string) => screen.getByLabelText<HTMLInputElement>(label);
const type = (label: string, value: string) =>
  fireEvent.change(field(label), { target: { value } });
const submitForm = () => fireEvent.submit(document.querySelector('form')!);

afterEach(cleanup);

describe('S3Buckets', () => {
  it('creates a bucket from the form and refreshes the list', async () => {
    const page = await open({ 'POST /api/v1/admin/s3-buckets': {} });

    fireEvent.click(screen.getByRole('button', { name: 'Create Bucket' }));
    expect(field('Region').value).toBe('us-east-1');
    expect(field('Secret Access Key').required).toBe(true);
    type('Label', 'offsite');
    type('Endpoint', 'https://offsite.example');
    type('Bucket Name', 'berth');
    type('Access Key ID', 'AKIA2');
    type('Secret Access Key', 's3cret');
    submitForm();

    await waitFor(() => expect(screen.queryByLabelText('Label')).toBeNull());
    expect(page.sent('POST')[0].body).toEqual({
      label: 'offsite',
      endpoint: 'https://offsite.example',
      region: 'us-east-1',
      bucket_name: 'berth',
      access_key_id: 'AKIA2',
      secret_access_key: 's3cret',
    });
    await waitFor(() => expect(page.sent('GET')).toHaveLength(2));
  });

  it('prefills an edit, never the secret, and saves to the same bucket', async () => {
    const page = await open({ 'PUT /api/v1/admin/s3-buckets/7': {} });

    fireEvent.click(screen.getByRole('button', { name: 'Edit garage' }));
    expect(field('Endpoint').value).toBe('https://s3.example');
    expect(field('Secret Access Key').value).toBe('');
    expect(field('Secret Access Key').required).toBe(false);
    type('Label', 'garage two');
    submitForm();

    await waitFor(() => expect(page.sent('PUT')).toHaveLength(1));
    const { id: _id, ...stored } = bucket;
    expect(page.sent('PUT')[0].body).toEqual({
      ...stored,
      label: 'garage two',
      secret_access_key: '',
    });
  });

  it('starts a create with an empty form after an edit was cancelled', async () => {
    await open();

    fireEvent.click(screen.getByRole('button', { name: 'Edit garage' }));
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    fireEvent.click(screen.getByRole('button', { name: 'Create Bucket' }));

    expect(field('Label').value).toBe('');
    expect(field('Region').value).toBe('us-east-1');
  });

  it('shows the reason when a save is refused, and clears it on the next attempt', async () => {
    let refused = true;
    await open({
      'PUT /api/v1/admin/s3-buckets/7': () =>
        refused ? serverError(409, 'a bucket with this label already exists') : {},
    });

    fireEvent.click(screen.getByRole('button', { name: 'Edit garage' }));
    submitForm();
    expect(await screen.findByText('a bucket with this label already exists')).toBeTruthy();

    refused = false;
    submitForm();
    await waitFor(() => expect(screen.queryByLabelText('Label')).toBeNull());
    expect(screen.queryByText('a bucket with this label already exists')).toBeNull();
  });

  it('shows why a bucket cannot be deleted', async () => {
    await open({
      'DELETE /api/v1/admin/s3-buckets/7': serverError(409, 'bucket is used by server local'),
    });

    fireEvent.click(screen.getByRole('button', { name: 'Delete garage' }));
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));

    expect(await screen.findByText('bucket is used by server local')).toBeTruthy();
  });

  it('says the list failed to load instead of claiming there are no buckets', async () => {
    renderWithApi(<S3Buckets />, { [LIST]: serverError(500, 'database is locked') });

    expect(await screen.findByText('database is locked')).toBeTruthy();
    expect(screen.queryByText('No S3 buckets configured')).toBeNull();
  });
});
