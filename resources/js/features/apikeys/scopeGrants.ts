import type {
  AddScopeRequest,
  APIKeyScopeInfo,
  GrantablePermissionsData,
} from '../../api/generated/models';
import { PERM_FILES_WRITE } from '../../shared/constants/permissions';
import {
  CODING_AGENT_PRESET,
  OPERATOR_PRESET,
  READ_ONLY_PRESET,
} from '../../shared/utils/permissionScopes';
import type {
  DenialReason,
  ScopeEntry,
  SkippedPermission,
} from '../../shared/utils/permissionScopes';

export const API_KEY_PRESETS = [READ_ONLY_PRESET, OPERATOR_PRESET, CODING_AGENT_PRESET];

export const isAdminPermission = (permission: string) => permission.startsWith('admin.');

export function apiKeyDenialReason(grantable: GrantablePermissionsData): DenialReason {
  return (serverId, permission) => {
    if (isAdminPermission(permission)) {
      return grantable.all_servers.includes(permission) ? null : 'Admin role required';
    }
    if (serverId === null) {
      return grantable.all_servers.includes(permission) ? null : 'Not held on any of your servers';
    }
    const server = grantable.servers.find((candidate) => candidate.server_id === serverId);
    if (!server) {
      return 'No access to this server';
    }
    return server.permissions.includes(permission) ? null : `Not held on ${server.server_name}`;
  };
}

export const scopeEntryFromInfo = (scope: APIKeyScopeInfo): ScopeEntry => ({
  serverId: scope.server_id ?? null,
  stackPattern: scope.stack_pattern,
  permission: scope.permission,
});

export const addScopeRequestFromEntry = (entry: ScopeEntry): AddScopeRequest => ({
  server_id: entry.serverId,
  stack_pattern: entry.stackPattern,
  permission: entry.permission,
});
export interface PresetState {
  presetId: string;
  stackPatterns: string[];
  allServers: boolean;
  serverIds: number[];
  fileEditing: boolean;
}

export const EMPTY_PRESET_STATE: PresetState = {
  presetId: '',
  stackPatterns: ['*'],
  allServers: true,
  serverIds: [],
  fileEditing: false,
};

export function presetPermissions(state: PresetState): string[] {
  const preset = API_KEY_PRESETS.find((candidate) => candidate.id === state.presetId);
  if (!preset) return [];
  return preset.id === CODING_AGENT_PRESET.id && state.fileEditing
    ? [...preset.permissions, PERM_FILES_WRITE]
    : preset.permissions;
}

export function presetScopeEntries(
  state: PresetState,
  denialReason: DenialReason
): { entries: ScopeEntry[]; skipped: SkippedPermission[] } {
  const patterns = state.stackPatterns.filter((pattern) => pattern.length > 0);
  const places: (number | null)[] = state.allServers ? [null] : state.serverIds;
  const entries: ScopeEntry[] = [];
  const skipped: SkippedPermission[] = [];
  for (const permission of presetPermissions(state)) {
    for (const serverId of places) {
      const reason = denialReason(serverId, permission);
      if (reason) {
        skipped.push({ permission, reason });
        continue;
      }
      for (const stackPattern of patterns) {
        entries.push({ serverId, stackPattern, permission });
      }
    }
  }
  return { entries, skipped };
}
