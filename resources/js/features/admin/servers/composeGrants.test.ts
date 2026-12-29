import { describe, expect, it } from 'vitest';
import type { StackStatus } from '../../../api/generated/models';
import { draftFromGrants, grantsFromDraft, stackPolicyState } from './composeGrants';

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
  ceiling: ['networks'],
  grants: noGrants,
  violations: [{ service: 'web', key: 'networks', value: 'shared-db', grant: 'networks' }],
};

describe('composeGrants', () => {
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
