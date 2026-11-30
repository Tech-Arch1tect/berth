import { describe, expect, it } from 'vitest';
import {
  OPERATOR_PRESET,
  applyPreset,
  cardErrors,
  diffEntries,
  draftFromEntries,
  entriesFromDraft,
  entryKey,
  failedEntryMessages,
  newScopeCard,
  permissionGroup,
} from './permissionScopes';
import type { ScopeEntry } from './permissionScopes';

const keys = (entries: ScopeEntry[]) => entries.map(entryKey).sort();

describe('scope drafts', () => {
  const saved: ScopeEntry[] = [
    { serverId: 1, stackPattern: 'web-*', permission: 'stacks.read' },
    { serverId: 1, stackPattern: 'web-*', permission: 'files.read' },
    { serverId: null, stackPattern: '*', permission: 'stacks.read' },
    { serverId: 2, stackPattern: '*', permission: 'admin.users.read' },
    { serverId: null, stackPattern: '*', permission: 'admin.users.read' },
  ];

  it('groups entries into one card per server and pattern, with admin permissions apart', () => {
    const draft = draftFromEntries(saved, ['admin.users.read']);
    expect(draft.cards.map((card) => [card.serverId, card.stackPattern, card.permissions])).toEqual(
      [
        [1, 'web-*', ['stacks.read', 'files.read']],
        [null, '*', ['stacks.read']],
      ]
    );
    expect(draft.accountWide).toEqual(['admin.users.read']);
  });

  it('turns a draft back into the same entries', () => {
    const plain = saved.slice(0, 3);
    expect(keys(entriesFromDraft(draftFromEntries(plain, [])))).toEqual(keys(plain));
  });

  it('reports additions and removals against what is saved', () => {
    const draft = draftFromEntries(saved.slice(0, 3), []);
    draft.cards[0].permissions = ['stacks.read', 'files.write'];
    const { added, removed } = diffEntries(saved.slice(0, 3), entriesFromDraft(draft));
    expect(keys(added)).toEqual(['1|web-*|files.write']);
    expect(keys(removed)).toEqual(['1|web-*|files.read']);
  });
});

describe('cardErrors', () => {
  it('marks a missing server, a bad pattern and a second card for the same place', () => {
    const noServer = newScopeCard(null);
    const badPattern = { ...newScopeCard(1), stackPattern: 'bad pattern' };
    const first = newScopeCard(2);
    const duplicate = newScopeCard(2);
    const errors = cardErrors([noServer, badPattern, first, duplicate], true);
    expect(errors).toEqual({
      [noServer.id]: 'Choose a server',
      [badPattern.id]: 'Only letters, numbers, dash, underscore, dot, and asterisk are allowed',
      [duplicate.id]: 'Another card already covers this server and stack pattern',
    });
  });

  it('accepts all servers when the editor allows it', () => {
    expect(cardErrors([newScopeCard(null)], false)).toEqual({});
  });
});

describe('applyPreset', () => {
  it('ticks what can be granted, skips what cannot and ignores what is not offered', () => {
    const card = { ...newScopeCard(1), permissions: ['files.write'] };
    const offered = ['stacks.read', 'stacks.manage', 'logs.read', 'files.write'];
    const { card: result, skipped } = applyPreset(card, OPERATOR_PRESET, offered, (_, name) =>
      name === 'stacks.manage' ? 'not yours' : null
    );
    expect(result.permissions).toEqual(['files.write', 'stacks.read', 'logs.read']);
    expect(skipped).toEqual([{ permission: 'stacks.manage', reason: 'not yours' }]);
  });
});

describe('failedEntryMessages', () => {
  it('maps indexed error keys back to the entries that were sent', () => {
    const sent: ScopeEntry[] = [
      { serverId: 1, stackPattern: '*', permission: 'stacks.read' },
      { serverId: 2, stackPattern: '*', permission: 'files.write' },
    ];
    expect(failedEntryMessages({ 'scopes.1': 'not yours', other: 'x' }, sent)).toEqual([
      { entry: sent[1], message: 'not yours' },
    ]);
  });
});

describe('permissionGroup', () => {
  it('places permissions in their area', () => {
    expect(
      [
        'stacks.create',
        'files.write',
        'logs.operations.read',
        'image-updates.read',
        'registries.manage',
        'backups.restore',
        'docker.maintenance.write',
        'servers.read',
        'something.new',
      ].map(permissionGroup)
    ).toEqual([
      'Stacks',
      'Files',
      'Logs',
      'Images and registries',
      'Images and registries',
      'Backups',
      'Server-wide',
      'Server-wide',
      'Other',
    ]);
  });
});
