import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { ApiError } from '../../api/client';
import { PermissionScopeEditor } from './PermissionScopeEditor';
import type { ScopeEntry } from '../utils/permissionScopes';

vi.mock('@tanstack/react-router', () => ({
  useBlocker: () => ({ status: 'idle' }),
}));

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

const renderEditor = (onSave: (entries: ScopeEntry[]) => Promise<unknown>, denied: string[] = []) =>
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
    />
  );

const tile = (name: string) => screen.getByRole('button', { name: new RegExp(`^${name}`) });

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
});
