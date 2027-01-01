import type { ComponentProps } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { ApiError } from '../../api/client';
import { PermissionScopeEditor } from './PermissionScopeEditor';
import type { ScopeEntry } from '../utils/permissionScopes';

const blocker = vi.hoisted(() => ({ status: 'idle', reset: vi.fn(), proceed: vi.fn() }));
vi.mock('@tanstack/react-router', () => ({ useBlocker: () => blocker }));

beforeEach(() => {
  blocker.status = 'idle';
});
afterEach(cleanup);

const permissions = [
  { name: 'stacks.read', description: 'View stacks' },
  { name: 'stacks.manage', description: 'Run compose operations' },
  { name: 'files.write', description: 'Modify files' },
];

const saved: ScopeEntry[] = [
  { serverId: 1, stackPattern: 'web-*', permission: 'stacks.read' },
  { serverId: 1, stackPattern: 'web-*', permission: 'files.write' },
];

const renderEditor = (
  onSave: (entries: ScopeEntry[]) => Promise<unknown>,
  denied: string[] = [],
  props: Partial<ComponentProps<typeof PermissionScopeEditor>> = {}
) =>
  render(
    <PermissionScopeEditor
      savedEntries={saved}
      permissions={permissions}
      servers={[
        { id: 1, name: 'alpha' },
        { id: 2, name: 'beta' },
      ]}
      allowAllServers
      presets={[]}
      denialReason={(_, name) => (denied.includes(name) ? 'Not held' : null)}
      onSave={onSave}
      emptyDescription="Nothing yet"
      {...props}
    />
  );

const tile = (name: string) =>
  screen.getByRole<HTMLButtonElement>('button', { name: new RegExp(`^${name}`) });
const change = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const saveButton = () => screen.getByRole<HTMLButtonElement>('button', { name: 'Save' });

describe('PermissionScopeEditor', () => {
  it('saves the whole desired set after a change and shows the pending difference', async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    renderEditor(onSave);
    expect(screen.queryByText('Save')).toBeNull();

    fireEvent.click(tile('stacks.manage'));
    expect(screen.getByText('+1')).toBeTruthy();

    fireEvent.click(screen.getByText('Save'));
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    expect(onSave.mock.calls[0][0]).toEqual([
      ...saved,
      { serverId: 1, stackPattern: 'web-*', permission: 'stacks.manage' },
    ]);
  });

  it('blocks ticking a permission that cannot be granted but allows removing it', () => {
    renderEditor(vi.fn(), ['stacks.manage', 'files.write']);
    expect((tile('stacks.manage') as HTMLButtonElement).disabled).toBe(true);
    const held = tile('files.write') as HTMLButtonElement;
    expect(held.disabled).toBe(false);
    expect(within(held).getByText('Not held')).toBeTruthy();

    fireEvent.click(held);
    expect(screen.getByText('\u22121')).toBeTruthy();
  });

  it('lists the entries the server refused', async () => {
    const onSave = vi.fn().mockRejectedValue(
      new ApiError(422, {
        error: {
          message: 'Some scopes cannot be granted; nothing was changed',
          details: { 'scopes.2': 'you do not have this permission to grant' },
        },
      })
    );
    renderEditor(onSave);
    fireEvent.click(tile('stacks.manage'));
    fireEvent.click(screen.getByText('Save'));

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('Some scopes cannot be granted; nothing was changed');
    expect(alert.textContent).toContain(
      'stacks.manage on alpha (stacks web-*): you do not have this permission to grant'
    );
  });

  it('refuses to save two cards for the same server and pattern', () => {
    renderEditor(vi.fn());
    fireEvent.click(screen.getByText('Add scope'));
    const servers = screen.getAllByLabelText('Server');
    const patterns = screen.getAllByLabelText('Stack pattern');
    fireEvent.change(servers[1], { target: { value: '1' } });
    fireEvent.change(patterns[1], { target: { value: 'web-*' } });
    fireEvent.click(screen.getAllByRole('button', { name: /^stacks\.manage/ })[1]);

    expect(
      screen.getByText('Another card already covers this server and stack pattern')
    ).toBeTruthy();
    expect((screen.getByText('Save') as HTMLButtonElement).disabled).toBe(true);
  });

  it('moves a whole card to another server and pattern', async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    renderEditor(onSave);
    change('Server', '');
    change('Stack pattern', 'prod-*');
    fireEvent.click(saveButton());
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    expect(onSave.mock.calls[0][0]).toEqual(
      saved.map((entry) => ({ ...entry, serverId: null, stackPattern: 'prod-*' }))
    );
  });

  it('ticks what a preset may grant, names what it skipped and saves nothing by itself', () => {
    const onSave = vi.fn();
    renderEditor(onSave, ['stacks.manage'], {
      savedEntries: [],
      presets: [{ id: 'ops', label: 'Operator', permissions: ['stacks.read', 'stacks.manage'] }],
    });
    expect(screen.getByText('Nothing yet')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Add scope' }));
    change('Preset', 'ops');
    expect(tile('stacks.read').getAttribute('aria-pressed')).toBe('true');
    expect(tile('stacks.manage').getAttribute('aria-pressed')).toBe('false');
    expect(screen.getByText('Skipped: stacks.manage (Not held)')).toBeTruthy();
    expect(onSave).not.toHaveBeenCalled();
  });

  it('puts everything back on discard, also a removed card', () => {
    renderEditor(vi.fn());
    fireEvent.click(screen.getByRole('button', { name: 'Remove alpha, stacks web-*' }));
    expect(screen.getByText('\u22122')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Discard' }));
    expect(tile('files.write').getAttribute('aria-pressed')).toBe('true');
    expect(screen.queryByRole('button', { name: 'Save' })).toBeNull();
  });

  it('refuses to save a pattern with characters that are not allowed', () => {
    renderEditor(vi.fn());
    change('Stack pattern', 'bad pattern');
    expect(screen.getByText(/^Only letters, numbers, dash/)).toBeTruthy();
    expect(screen.getByLabelText('Stack pattern').getAttribute('aria-invalid')).toBe('true');
    expect(saveButton().disabled).toBe(true);
  });

  it('asks for a server when all servers is not offered', () => {
    renderEditor(vi.fn(), [], { savedEntries: [], servers: [], allowAllServers: false });
    fireEvent.click(screen.getByRole('button', { name: 'Add scope' }));
    fireEvent.click(tile('stacks.read'));
    expect(screen.getAllByText('Choose a server').length).toBe(2);
    expect(saveButton().disabled).toBe(true);
  });

  it('keeps a saved server that is not offered any more', () => {
    renderEditor(vi.fn(), [], { savedEntries: [{ ...saved[0], serverId: 9 }] });
    const server = screen.getByLabelText<HTMLSelectElement>('Server');
    expect(server.value).toBe('9');
    expect(server.selectedOptions[0].text).toBe('Server #9');
  });

  it('saves admin permissions for the whole account, apart from the cards', async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    renderEditor(onSave, [], {
      accountWidePermissions: [{ name: 'admin.users.read', description: 'View users' }],
    });
    const accountWide = screen.getByRole('region', { name: 'Account-wide (admin)' });
    fireEvent.click(within(accountWide).getByRole('button', { name: /^admin\.users\.read/ }));
    fireEvent.click(saveButton());
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    expect(onSave.mock.calls[0][0]).toEqual([
      ...saved,
      { serverId: null, stackPattern: '*', permission: 'admin.users.read' },
    ]);
  });

  it('groups permissions by area and names each group', () => {
    renderEditor(vi.fn(), [], {
      permissions: [...permissions, { name: 'registries.manage', description: '' }],
    });
    const group = screen.getByRole('group', { name: 'Images and registries' });
    expect(within(group).getAllByRole('button')).toHaveLength(1);
    expect(
      within(screen.getByRole('group', { name: 'Stacks' })).getAllByRole('button')
    ).toHaveLength(2);
  });

  it('asks before leaving with unsaved changes', () => {
    blocker.status = 'blocked';
    renderEditor(vi.fn());
    fireEvent.click(tile('stacks.manage'));
    expect(screen.getByText('Leave the page and discard 1 unsaved change?')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Discard and leave' }));
    expect(blocker.proceed).toHaveBeenCalledTimes(1);
  });
});
