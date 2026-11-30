import {
  PERM_BACKUPS_READ,
  PERM_FILES_READ,
  PERM_IMAGE_UPDATES_READ,
  PERM_LOGS_OPERATIONS_READ,
  PERM_LOGS_READ,
  PERM_SERVERS_READ,
  PERM_STACKS_MANAGE,
  PERM_STACKS_READ,
} from '../constants/permissions';

export interface ScopeEntry {
  serverId: number | null;
  stackPattern: string;
  permission: string;
}

export interface ScopeCard {
  id: string;
  serverId: number | null;
  stackPattern: string;
  permissions: string[];
}

export interface ScopeDraft {
  cards: ScopeCard[];
  accountWide: string[];
}

export interface PermissionPreset {
  id: string;
  label: string;
  permissions: string[];
}

export interface SkippedPermission {
  permission: string;
  reason: string;
}

export type DenialReason = (serverId: number | null, permission: string) => string | null;

const READ_ONLY_PERMISSIONS = [
  PERM_SERVERS_READ,
  PERM_STACKS_READ,
  PERM_LOGS_READ,
  PERM_FILES_READ,
  PERM_IMAGE_UPDATES_READ,
  PERM_BACKUPS_READ,
  PERM_LOGS_OPERATIONS_READ,
];

export const READ_ONLY_PRESET: PermissionPreset = {
  id: 'read-only',
  label: 'Read only',
  permissions: READ_ONLY_PERMISSIONS,
};

export const OPERATOR_PRESET: PermissionPreset = {
  id: 'operator',
  label: 'Operator',
  permissions: [...READ_ONLY_PERMISSIONS, PERM_STACKS_MANAGE],
};

export const CODING_AGENT_PRESET: PermissionPreset = {
  id: 'coding-agent',
  label: 'Coding agent',
  permissions: [PERM_SERVERS_READ, PERM_STACKS_READ, PERM_FILES_READ],
};

export const PERMISSION_GROUPS = [
  'Stacks',
  'Files',
  'Logs',
  'Images and registries',
  'Backups',
  'Server-wide',
  'Other',
] as const;

export type PermissionGroup = (typeof PERMISSION_GROUPS)[number];

export function permissionGroup(permission: string): PermissionGroup {
  if (permission.startsWith('stacks.')) return 'Stacks';
  if (permission.startsWith('files.')) return 'Files';
  if (permission.startsWith('logs.')) return 'Logs';
  if (permission.startsWith('image-updates.') || permission.startsWith('registries.')) {
    return 'Images and registries';
  }
  if (permission.startsWith('backups.')) return 'Backups';
  if (permission === PERM_SERVERS_READ || permission.startsWith('docker.')) return 'Server-wide';
  return 'Other';
}

const MAX_STACK_PATTERN_LENGTH = 255;
const STACK_PATTERN_ALLOWED = /^[A-Za-z0-9._*-]+$/;

export function stackPatternError(pattern: string): string | null {
  if (pattern.length === 0) {
    return 'Stack pattern is required';
  }
  if (pattern.length > MAX_STACK_PATTERN_LENGTH) {
    return `Stack pattern must be ${MAX_STACK_PATTERN_LENGTH} characters or fewer`;
  }
  if (!STACK_PATTERN_ALLOWED.test(pattern)) {
    return 'Only letters, numbers, dash, underscore, dot, and asterisk are allowed';
  }
  return null;
}

let cardCounter = 0;

export function newScopeCard(serverId: number | null): ScopeCard {
  cardCounter += 1;
  return { id: `scope-card-${cardCounter}`, serverId, stackPattern: '*', permissions: [] };
}

const placeKey = (serverId: number | null, stackPattern: string) =>
  `${serverId ?? '*'}|${stackPattern}`;

export const entryKey = (entry: ScopeEntry) =>
  `${placeKey(entry.serverId, entry.stackPattern)}|${entry.permission}`;

export function draftFromEntries(entries: ScopeEntry[], accountWideNames: string[]): ScopeDraft {
  const cards = new Map<string, ScopeCard>();
  const accountWide: string[] = [];
  for (const entry of entries) {
    if (accountWideNames.includes(entry.permission)) {
      if (!accountWide.includes(entry.permission)) accountWide.push(entry.permission);
      continue;
    }
    const key = placeKey(entry.serverId, entry.stackPattern);
    let card = cards.get(key);
    if (!card) {
      card = { ...newScopeCard(entry.serverId), stackPattern: entry.stackPattern };
      cards.set(key, card);
    }
    if (!card.permissions.includes(entry.permission)) card.permissions.push(entry.permission);
  }
  return { cards: [...cards.values()], accountWide };
}

export function entriesFromDraft(draft: ScopeDraft): ScopeEntry[] {
  const entries = new Map<string, ScopeEntry>();
  const add = (entry: ScopeEntry) => entries.set(entryKey(entry), entry);
  for (const card of draft.cards) {
    for (const permission of card.permissions) {
      add({ serverId: card.serverId, stackPattern: card.stackPattern, permission });
    }
  }
  for (const permission of draft.accountWide) {
    add({ serverId: null, stackPattern: '*', permission });
  }
  return [...entries.values()];
}

export function diffEntries(saved: ScopeEntry[], desired: ScopeEntry[]) {
  const savedKeys = new Set(saved.map(entryKey));
  const desiredKeys = new Set(desired.map(entryKey));
  return {
    added: desired.filter((entry) => !savedKeys.has(entryKey(entry))),
    removed: saved.filter((entry) => !desiredKeys.has(entryKey(entry))),
  };
}

export function cardErrors(cards: ScopeCard[], serverRequired: boolean): Record<string, string> {
  const errors: Record<string, string> = {};
  const seen = new Set<string>();
  for (const card of cards) {
    const patternError = stackPatternError(card.stackPattern);
    const key = placeKey(card.serverId, card.stackPattern);
    if (serverRequired && card.serverId === null) {
      errors[card.id] = 'Choose a server';
    } else if (patternError) {
      errors[card.id] = patternError;
    } else if (seen.has(key)) {
      errors[card.id] = 'Another card already covers this server and stack pattern';
    }
    seen.add(key);
  }
  return errors;
}

export function applyPreset(
  card: ScopeCard,
  preset: PermissionPreset,
  offered: string[],
  denialReason: DenialReason
): { card: ScopeCard; skipped: SkippedPermission[] } {
  const permissions = [...card.permissions];
  const skipped: SkippedPermission[] = [];
  for (const permission of preset.permissions) {
    if (!offered.includes(permission) || permissions.includes(permission)) continue;
    const reason = denialReason(card.serverId, permission);
    if (reason) {
      skipped.push({ permission, reason });
      continue;
    }
    permissions.push(permission);
  }
  return { card: { ...card, permissions }, skipped };
}

export function failedEntryMessages(
  details: Record<string, string>,
  sent: ScopeEntry[]
): { entry: ScopeEntry; message: string }[] {
  return Object.entries(details).flatMap(([key, message]) => {
    const match = /\.(\d+)$/.exec(key);
    const entry = match ? sent[Number(match[1])] : undefined;
    return entry ? [{ entry, message }] : [];
  });
}
