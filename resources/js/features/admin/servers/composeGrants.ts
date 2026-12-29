import type { Grants, StackStatus, Violation } from '../../../api/generated/models';

export type ListKind =
  | 'networks'
  | 'volumes'
  | 'container_names'
  | 'external_links'
  | 'capabilities'
  | 'devices'
  | 'host_namespaces'
  | 'build';
export type SwitchKind = 'docker_socket' | 'privileged';
export type GrantKind = ListKind | SwitchKind | 'host_paths';

export interface GrantType {
  kind: GrantKind;
  label: string;
  description: string;
}

export const GRANT_TYPES: GrantType[] = [
  { kind: 'networks', label: 'External networks', description: 'One network name per line.' },
  {
    kind: 'volumes',
    label: 'Volumes',
    description: 'Volumes owned by other stacks or created outside Berth, one name per line.',
  },
  {
    kind: 'container_names',
    label: 'Container names',
    description: 'Names the stack may set with container_name, one per line.',
  },
  {
    kind: 'external_links',
    label: 'External links',
    description: 'Containers outside the stack it may link with external_links, one per line.',
  },
  {
    kind: 'capabilities',
    label: 'Capabilities',
    description: 'Linux capabilities for cap_add, one per line, for example NET_ADMIN.',
  },
  { kind: 'devices', label: 'Devices', description: 'Host device paths, one per line, or gpu.' },
  {
    kind: 'host_paths',
    label: 'Host paths',
    description: 'Directories on the server the stack may bind, and everything beneath them.',
  },
  {
    kind: 'host_namespaces',
    label: 'Host namespaces',
    description: 'One of network, pid, ipc or uts per line.',
  },
  {
    kind: 'docker_socket',
    label: 'Docker socket',
    description:
      'Bind the Docker socket. Containers with it control every container on the server.',
  },
  {
    kind: 'privileged',
    label: 'Privileged',
    description: 'Run privileged containers and set security_opt, runtime or sysctls.',
  },
  {
    kind: 'build',
    label: 'Build features',
    description: 'One of ssh, secrets or host_network per line.',
  },
];

export const grantLabel = (kind: string) =>
  GRANT_TYPES.find((type) => type.kind === kind)?.label ?? kind;

export interface HostPathDraft {
  path: string;
  readOnly: boolean;
}

export interface GrantsDraft {
  lists: Record<ListKind, string>;
  hostPaths: HostPathDraft[];
  dockerSocket: boolean;
  privileged: boolean;
}

const LIST_KINDS: ListKind[] = [
  'networks',
  'volumes',
  'container_names',
  'external_links',
  'capabilities',
  'devices',
  'host_namespaces',
  'build',
];

export function draftFromGrants(grants: Grants): GrantsDraft {
  const lists = {} as Record<ListKind, string>;
  for (const kind of LIST_KINDS) {
    lists[kind] = (grants[kind] ?? []).join('\n');
  }
  return {
    lists,
    hostPaths: (grants.host_paths ?? []).map((grant) => ({
      path: grant.path,
      readOnly: grant.read_only,
    })),
    dockerSocket: grants.docker_socket,
    privileged: grants.privileged,
  };
}

function lines(text: string): string[] {
  const seen = new Set<string>();
  for (const line of text.split('\n')) {
    const value = line.trim();
    if (value !== '') seen.add(value);
  }
  return [...seen];
}

export function grantsFromDraft(draft: GrantsDraft): Grants {
  const grants = {
    host_paths: draft.hostPaths
      .filter((grant) => grant.path.trim() !== '')
      .map((grant) => ({ path: grant.path.trim(), read_only: grant.readOnly })),
    docker_socket: draft.dockerSocket,
    privileged: draft.privileged,
  } as Grants;
  for (const kind of LIST_KINDS) {
    grants[kind] = lines(draft.lists[kind]);
  }
  return grants;
}

export function grantedKinds(grants: Grants): GrantKind[] {
  return GRANT_TYPES.map((type) => type.kind).filter((kind) => {
    if (kind === 'docker_socket' || kind === 'privileged') return grants[kind];
    return (grants[kind] ?? []).length > 0;
  });
}

export type StackPolicyState = 'allowed' | 'refused' | 'unreadable';

export function stackPolicyState(stack: StackStatus): StackPolicyState {
  if (stack.load_error) return 'unreadable';
  return stack.violations.length > 0 ? 'refused' : 'allowed';
}

type DirectListKind =
  'networks' | 'volumes' | 'container_names' | 'external_links' | 'capabilities' | 'devices';

function isListKind(kind: string): kind is DirectListKind {
  return (
    kind === 'networks' ||
    kind === 'volumes' ||
    kind === 'container_names' ||
    kind === 'external_links' ||
    kind === 'capabilities' ||
    kind === 'devices'
  );
}

export function canGrantDirectly(violation: Violation, ceiling: string[]): boolean {
  const kind = violation.grant;
  if (!kind || !ceiling.includes(kind)) return false;
  return isListKind(kind) || kind === 'docker_socket' || kind === 'privileged';
}

export function applyViolation(draft: GrantsDraft, violation: Violation): GrantsDraft {
  const kind = violation.grant;
  if (kind === 'docker_socket') return { ...draft, dockerSocket: true };
  if (kind === 'privileged') return { ...draft, privileged: true };
  if (!kind || !isListKind(kind)) return draft;
  const current = lines(draft.lists[kind]);
  if (current.includes(violation.value)) return draft;
  return { ...draft, lists: { ...draft.lists, [kind]: [...current, violation.value].join('\n') } };
}
