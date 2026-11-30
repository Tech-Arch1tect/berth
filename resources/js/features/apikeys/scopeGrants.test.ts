import { describe, expect, it } from 'vitest';
import type { GrantablePermissionsData } from '../../api/generated/models';
import { EMPTY_PRESET_STATE, apiKeyDenialReason, presetScopeEntries } from './scopeGrants';

const grantable: GrantablePermissionsData = {
  permissions: [],
  all_servers: ['servers.read', 'stacks.read', 'files.read', 'files.write'],
  servers: [
    {
      server_id: 1,
      server_name: 'alpha',
      permissions: ['servers.read', 'stacks.read', 'files.read', 'files.write'],
    },
    {
      server_id: 2,
      server_name: 'beta',
      permissions: ['servers.read', 'stacks.read', 'files.read'],
    },
  ],
};

describe('apiKeyDenialReason', () => {
  const reason = apiKeyDenialReason(grantable);

  it('allows what the grantable lists contain', () => {
    expect(reason(null, 'stacks.read')).toBeNull();
    expect(reason(1, 'files.write')).toBeNull();
  });

  it('names why a permission cannot be granted', () => {
    expect(reason(null, 'admin.users.read')).toBe('Admin role required');
    expect(reason(null, 'backups.restore')).toBe('Not held on any of your servers');
    expect(reason(2, 'files.write')).toBe('Not held on beta');
    expect(reason(9, 'stacks.read')).toBe('No access to this server');
  });
});

describe('presetScopeEntries', () => {
  it('builds one entry per permission, server and pattern, leaving out what cannot be granted', () => {
    const { entries, skipped } = presetScopeEntries(
      {
        ...EMPTY_PRESET_STATE,
        presetId: 'coding-agent',
        fileEditing: true,
        allServers: false,
        serverIds: [1, 2],
        stackPatterns: ['web-*', ''],
      },
      apiKeyDenialReason(grantable)
    );
    expect(entries.filter((entry) => entry.permission === 'files.write')).toEqual([
      { serverId: 1, stackPattern: 'web-*', permission: 'files.write' },
    ]);
    expect(entries).toHaveLength(7);
    expect(skipped).toEqual([{ permission: 'files.write', reason: 'Not held on beta' }]);
  });

  it('grants nothing without a preset', () => {
    expect(presetScopeEntries(EMPTY_PRESET_STATE, apiKeyDenialReason(grantable)).entries).toEqual(
      []
    );
  });
});
