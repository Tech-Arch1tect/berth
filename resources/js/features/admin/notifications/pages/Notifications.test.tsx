import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import {
  renderWithApi,
  serverError,
  type ApiRoutes,
} from '../../../../shared/testing/renderWithApi';
import Notifications from './Notifications';

const BASE = '/api/v1/admin/notification-destinations';
const JOBS = 'GET /api/v1/schedules';

const hook = {
  id: 3,
  name: 'ops hook',
  kind: 'webhook',
  email_addresses: [],
  created_at: '2026-12-01T10:00:00Z',
  updated_at: '2026-12-01T10:00:00Z',
};
const mail = {
  ...hook,
  id: 4,
  name: 'ops mail',
  kind: 'email',
  email_addresses: ['ops@example.com', 'oncall@example.com'],
};
const jobs = [
  { id: 1, name: 'patch core', destinations: [{ id: 3, name: 'ops hook', kind: 'webhook' }] },
  { id: 2, name: 'patch edge', destinations: [{ id: 3, name: 'ops hook', kind: 'webhook' }] },
  { id: 5, name: 'nightly dump', destinations: [] },
];

const open = async (routes: ApiRoutes = {}) => {
  const page = renderWithApi(<Notifications />, {
    [`GET ${BASE}`]: { body: { success: true, data: [hook, mail] } },
    [JOBS]: { body: { success: true, data: jobs } },
    ...routes,
  });
  await screen.findByText('ops hook');
  return page;
};

const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const submitForm = () => fireEvent.submit(document.querySelector('form')!);

afterEach(cleanup);

describe('Notifications', () => {
  it('never shows a webhook URL and lists email addresses', async () => {
    await open();
    expect(screen.getByText('Webhook (URL hidden)')).toBeTruthy();
    expect(screen.getByText('ops@example.com, oncall@example.com')).toBeTruthy();
  });

  it('creates a webhook destination and refreshes the lists', async () => {
    const page = await open({ [`POST ${BASE}`]: {} });

    click('Create Destination');
    type('Name', ' ntfy relay ');
    fireEvent.click(screen.getByLabelText('Webhook'));
    type('Webhook URL', 'https://relay.example/hook');
    submitForm();

    await waitFor(() => expect(screen.queryByLabelText('Name')).toBeNull());
    expect(page.sent('POST')[0].body).toEqual({
      name: 'ntfy relay',
      kind: 'webhook',
      email_addresses: [],
      webhook_url: 'https://relay.example/hook',
    });
    await waitFor(() => expect(page.sent('GET')).toHaveLength(4));
  });

  it('splits email addresses on lines and commas', async () => {
    const page = await open({ [`POST ${BASE}`]: {} });

    click('Create Destination');
    type('Name', 'on call');
    type('Email addresses', 'a@example.com, b@example.com\n\nc@example.com');
    submitForm();

    await waitFor(() => expect(page.sent('POST')).toHaveLength(1));
    expect(page.sent('POST')[0].body).toEqual({
      name: 'on call',
      kind: 'email',
      email_addresses: ['a@example.com', 'b@example.com', 'c@example.com'],
      webhook_url: '',
    });
  });

  it('keeps the stored webhook URL when an edit leaves it blank', async () => {
    const page = await open({ [`PUT ${BASE}/3`]: {} });

    click('Edit ops hook');
    expect(screen.queryByLabelText('Email')).toBeNull();
    expect(screen.getByLabelText<HTMLInputElement>('Webhook URL').value).toBe('');
    type('Name', 'ops alerts');
    submitForm();

    await waitFor(() => expect(page.sent('PUT')).toHaveLength(1));
    expect(page.sent('PUT')[0].body).toEqual({
      name: 'ops alerts',
      kind: 'webhook',
      email_addresses: [],
      webhook_url: '',
    });
  });

  it('names the jobs a deletion removes the destination from', async () => {
    await open();
    await waitFor(() => expect(screen.getByText('2')).toBeTruthy());
    click('Delete ops hook');
    expect(screen.getByText(/stop notifying it: patch core, patch edge\./)).toBeTruthy();
  });

  it('does not claim a destination is unused when the jobs could not be loaded', async () => {
    const page = await open({ [JOBS]: serverError(500, 'database is locked') });
    await waitFor(() => expect(page.sent('GET')).toHaveLength(2));
    click('Delete ops hook');
    expect(screen.queryByText(/No scheduled job uses it/)).toBeNull();
    expect(screen.getByText(/could not be checked/)).toBeTruthy();
  });

  it('reports why a test notification was not sent', async () => {
    const page = await open({
      [`POST ${BASE}/3/test`]: {
        body: {
          success: true,
          data: { state: 'failed', reason: 'the webhook answered with status 500' },
        },
      },
    });
    click('Send a test notification to ops hook');
    expect(
      await screen.findByText(
        'The test notification to ops hook was not sent: the webhook answered with status 500.'
      )
    ).toBeTruthy();
    expect(page.sent('POST')).toHaveLength(1);
  });

  it('confirms a test notification that was sent', async () => {
    await open({
      [`POST ${BASE}/4/test`]: { body: { success: true, data: { state: 'sent', reason: '' } } },
    });
    click('Send a test notification to ops mail');
    expect((await screen.findByRole('status')).textContent).toBe(
      'Test notification sent to ops mail.'
    );
  });

  it('shows why the server refused a save, a delete and a test', async () => {
    await open({
      [`POST ${BASE}`]: serverError(400, 'name is already used'),
      [`DELETE ${BASE}/3`]: serverError(500, 'delete refused'),
      [`POST ${BASE}/3/test`]: serverError(500, 'mail is not configured'),
    });
    click('Create Destination');
    type('Name', 'ops hook');
    submitForm();
    expect(await screen.findByText('name is already used')).toBeTruthy();
    click('Cancel');

    click('Delete ops hook');
    click('Delete');
    expect(await screen.findByText('delete refused')).toBeTruthy();

    click('Send a test notification to ops hook');
    expect(await screen.findByText('mail is not configured')).toBeTruthy();
  });

  it('says the list failed to load', async () => {
    renderWithApi(<Notifications />, {
      [`GET ${BASE}`]: serverError(500, 'database is locked'),
      [JOBS]: { body: { success: true, data: jobs } },
    });
    expect(await screen.findByText('database is locked')).toBeTruthy();
    expect(screen.queryByText('No notification destinations')).toBeNull();
  });
});
