import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { StackStatus } from '../../../../api/generated/models';
import { ApiError } from '../../../../api/client';
import { ComposeGrantsModal } from './ComposeGrantsModal';
import { grantsFromDraft, draftFromGrants, stackPolicyState } from '../composeGrants';

const saveGrants = vi.fn();

vi.mock('../../../../api/generated/compose-grants/compose-grants', () => ({
  usePutApiV1AdminServersServeridStacksStacknameComposeGrants: () => ({
    mutateAsync: saveGrants,
    isPending: false,
  }),
}));

const noGrants = {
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

const refusedStack: StackStatus = {
  name: 'media',
  ceiling: ['networks', 'container_names', 'external_links', 'capabilities', 'host_paths'],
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

beforeEach(() => {
  saveGrants.mockReset().mockResolvedValue(undefined);
  window.matchMedia = vi.fn().mockReturnValue({
    matches: false,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  });
});
afterEach(cleanup);

const renderModal = (onSaved = vi.fn()) =>
  render(
    <ComposeGrantsModal serverid={3} stack={refusedStack} onClose={vi.fn()} onSaved={onSaved} />
  );

describe('ComposeGrantsModal', () => {
  it('offers Grant only for violations the agent accepts and that name the item itself', () => {
    renderModal();
    expect(screen.getByRole('button', { name: 'Grant shared-db' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Grant NET_ADMIN' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Grant media-proxy' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Grant shared-cache' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Grant true' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Grant /srv/media' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Grant /bin/sh' })).toBeNull();
    expect(screen.getByText('Cannot be granted')).toBeTruthy();
    expect(
      screen.getByText(/Needs the Privileged grant, which this server's agent does not accept/)
    ).toBeTruthy();
    expect(screen.getByText('Needs the External links grant')).toBeTruthy();
  });

  it('disables grant types outside the ceiling', () => {
    renderModal();
    expect((screen.getByLabelText('Volumes') as HTMLTextAreaElement).disabled).toBe(true);
    expect((screen.getByLabelText(/Privileged/) as HTMLInputElement).disabled).toBe(true);
    expect((screen.getByLabelText('External networks') as HTMLTextAreaElement).disabled).toBe(
      false
    );
  });

  it('saves the whole document including granted violations and keeps existing grants', async () => {
    const onSaved = vi.fn();
    renderModal(onSaved);
    fireEvent.click(screen.getByRole('button', { name: 'Grant shared-db' }));
    fireEvent.click(screen.getByRole('button', { name: 'Grant NET_ADMIN' }));
    fireEvent.click(screen.getByRole('button', { name: 'Grant media-proxy' }));
    fireEvent.click(screen.getByRole('button', { name: 'Grant shared-cache' }));
    fireEvent.click(screen.getByRole('button', { name: 'Add host path' }));
    fireEvent.change(screen.getByLabelText('Host path 1'), { target: { value: ' /srv/media ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(saveGrants).toHaveBeenCalledWith({
      serverid: 3,
      stackname: 'media',
      data: {
        ...noGrants,
        networks: ['proxy', 'shared-db'],
        container_names: ['media-proxy'],
        external_links: ['shared-cache'],
        capabilities: ['NET_ADMIN'],
        host_paths: [{ path: '/srv/media', read_only: true }],
      },
    });
  });

  it('shows the server refusal and stays open', async () => {
    const onSaved = vi.fn();
    saveGrants.mockRejectedValue(
      new ApiError(400, { error: { message: 'host path overlaps stack "films"' } })
    );
    renderModal(onSaved);
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('host path overlaps stack "films"')).toBeTruthy();
    expect(onSaved).not.toHaveBeenCalled();
  });
});

describe('composeGrants helpers', () => {
  it('drops blank and repeated lines when building the document', () => {
    const draft = draftFromGrants(noGrants);
    draft.lists.networks = ' proxy \n\nproxy\nshared ';
    draft.hostPaths = [{ path: '  ', readOnly: false }];
    expect(grantsFromDraft(draft)).toEqual({ ...noGrants, networks: ['proxy', 'shared'] });
  });

  it('reports a stack that cannot be loaded separately from a refused one', () => {
    expect(stackPolicyState({ ...refusedStack, load_error: 'yaml: line 3' })).toBe('unreadable');
    expect(stackPolicyState(refusedStack)).toBe('refused');
    expect(stackPolicyState({ ...refusedStack, violations: [] })).toBe('allowed');
  });
});
