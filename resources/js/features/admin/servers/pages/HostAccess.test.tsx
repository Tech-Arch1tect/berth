import type { ReactNode } from 'react';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Grants, StackStatus } from '../../../../api/generated/models';
import { renderWithApi, serverError } from '../../../../shared/testing/renderWithApi';
import HostAccess from './HostAccess';

vi.mock('@tanstack/react-router', () => ({
  useParams: () => ({ serverid: '3' }),
  Link: ({ children }: { children: ReactNode }) => <a href="/">{children}</a>,
}));

const BASE = '/api/v1/admin/servers/3';
const LIST = `GET ${BASE}/compose-grants`;
const SAVE = `PUT ${BASE}/stacks/media/compose-grants`;
const SERVER = { 'GET /api/v1/servers/3': { body: { data: { server: { name: 'atlas' } } } } };

const noGrants: Grants = {
  networks: [],
  volumes: [],
  container_names: [],
  external_links: [],
  capabilities: [],
  devices: [],
  host_paths: [],
  host_namespaces: [],
  docker_socket: false,
  privileged: false,
  build: [],
};

const ceiling = ['networks', 'container_names', 'external_links', 'capabilities', 'host_paths'];

const media: StackStatus = {
  name: 'media',
  ceiling,
  grants: { ...noGrants, networks: ['proxy'] },
  violations: [
    { service: 'web', key: 'networks', value: 'shared-db', grant: 'networks' },
    { service: 'web', key: 'cap_add', value: 'NET_ADMIN', grant: 'capabilities' },
    { service: 'web', key: 'container_name', value: 'media-proxy', grant: 'container_names' },
    { service: 'web', key: 'external_links', value: 'shared-cache', grant: 'external_links' },
    { service: 'web', key: 'privileged', value: 'true', grant: 'privileged' },
    { service: 'web', key: 'volumes', value: '/srv/media', grant: 'host_paths' },
    { service: 'web', key: 'provider', value: '/bin/sh' },
  ],
};
const quiet: StackStatus = { name: 'quiet', ceiling, grants: noGrants, violations: [] };
const broken: StackStatus = { ...quiet, name: 'broken', load_error: 'yaml: line 3' };

const open = async (save = {}) => {
  const page = renderWithApi(<HostAccess />, {
    ...SERVER,
    [LIST]: { body: { data: { ceiling, stacks: [media, quiet, broken] } } },
    [SAVE]: save,
  });
  await screen.findByRole('button', { name: 'Edit host access for media' });
  return page;
};

const edit = (stack: string) =>
  fireEvent.click(screen.getByRole('button', { name: `Edit host access for ${stack}` }));
const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
const area = (label: string) => screen.getByLabelText<HTMLTextAreaElement>(label);

afterEach(cleanup);

describe('HostAccess', () => {
  it('lists each stack with its policy state and the types the agent accepts', async () => {
    await open();

    expect(screen.getByText('Refused (7)')).toBeTruthy();
    expect(screen.getByText('Allowed')).toBeTruthy();
    expect(screen.getByText('Cannot load')).toBeTruthy();
    expect(screen.getAllByText('External networks')).toHaveLength(1);
    expect(
      screen.getByText(
        /agent accepts: External networks, Container names, External links, Capabilities, Host paths\./
      )
    ).toBeTruthy();
    expect((await screen.findAllByText('atlas')).length).toBeGreaterThan(0);
  });

  it('gives the reason when the policies cannot be loaded', async () => {
    renderWithApi(<HostAccess />, { ...SERVER, [LIST]: serverError(503, 'agent is unreachable') });

    expect(await screen.findByText('agent is unreachable')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Try Again' })).toBeTruthy();
    expect(screen.queryByText('No stacks on this server')).toBeNull();
  });

  it('offers Grant only for refusals the agent accepts and that name the item itself', async () => {
    await open();
    edit('media');

    for (const value of ['shared-db', 'NET_ADMIN', 'media-proxy', 'shared-cache']) {
      expect(screen.getByRole('button', { name: `Grant ${value}` })).toBeTruthy();
    }
    for (const value of ['true', '/srv/media', '/bin/sh']) {
      expect(screen.queryByRole('button', { name: `Grant ${value}` })).toBeNull();
    }
    expect(screen.getByText('Cannot be granted')).toBeTruthy();
    expect(
      screen.getByText(/Needs the Privileged grant, which this server's agent does not accept/)
    ).toBeTruthy();
    expect(screen.getByText('Needs the External links grant')).toBeTruthy();
  });

  it('disables the grant types the agent does not accept', async () => {
    await open();
    edit('media');

    expect(area('Volumes').disabled).toBe(true);
    expect(screen.getByLabelText<HTMLInputElement>(/Privileged/).disabled).toBe(true);
    expect(area('External networks').disabled).toBe(false);
    expect(screen.getAllByText(/does not accept this grant type/)).toHaveLength(6);
  });

  it('saves every grant, old and new, then closes and reloads the list', async () => {
    const page = await open();
    edit('media');
    for (const value of ['shared-db', 'NET_ADMIN', 'media-proxy', 'shared-cache']) {
      click(`Grant ${value}`);
    }
    click('Add host path');
    click('Add host path');
    fireEvent.change(screen.getByLabelText('Host path 1'), { target: { value: '/tmp' } });
    fireEvent.change(screen.getByLabelText('Host path 2'), { target: { value: ' /srv/media ' } });
    click('Remove host path /tmp');
    click('Save');

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(page.sent('PUT')[0].body).toEqual({
      ...noGrants,
      networks: ['proxy', 'shared-db'],
      container_names: ['media-proxy'],
      external_links: ['shared-cache'],
      capabilities: ['NET_ADMIN'],
      host_paths: [{ path: '/srv/media', read_only: true }],
    });
    await waitFor(() =>
      expect(page.requests.filter((r) => r.url.endsWith('3/compose-grants'))).toHaveLength(2)
    );
  });

  it('shows why a save was refused and keeps what was typed', async () => {
    await open(serverError(400, 'host path overlaps stack "films"'));
    edit('media');
    fireEvent.change(area('External networks'), { target: { value: 'edge' } });
    click('Save');

    expect(await screen.findByText('host path overlaps stack "films"')).toBeTruthy();
    expect(area('External networks').value).toBe('edge');
  });

  it('starts each stack from its own grants and explains one that cannot be read', async () => {
    await open();
    edit('media');
    expect(area('External networks').value).toBe('proxy');
    click('Cancel');
    edit('broken');

    expect(area('External networks').value).toBe('');
    expect(screen.getByText('yaml: line 3')).toBeTruthy();
  });
});
