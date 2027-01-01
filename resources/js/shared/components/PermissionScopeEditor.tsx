import { useState } from 'react';
import { useBlocker } from '@tanstack/react-router';
import { PlusIcon, ShieldCheckIcon, TrashIcon } from '@heroicons/react/24/outline';
import { Banner } from './Banner';
import { Button } from './Button';
import { ConfirmationModal } from './ConfirmationModal';
import { Section } from './Details';
import { EmptyState } from './EmptyState';
import { SelectField, TextField } from './TextField';
import { ToggleTile } from './ToggleTile';
import { fieldErrorsFromApiError, messageFromApiError } from '../utils/api-errors';
import { countOf } from '../utils/formatters';
import {
  PERMISSION_GROUPS,
  applyPreset,
  cardErrors,
  diffEntries,
  draftFromEntries,
  entriesFromDraft,
  entryKey,
  failedEntryMessages,
  newScopeCard,
  permissionGroup,
} from '../utils/permissionScopes';
import type {
  DenialReason,
  PermissionPreset,
  ScopeCard,
  ScopeEntry,
} from '../utils/permissionScopes';

interface PermissionOption {
  name: string;
  description: string;
}

export interface ServerOption {
  id: number;
  name: string;
}

interface PermissionTilesProps {
  serverId: number | null;
  options: PermissionOption[];
  ticked: string[];
  denialReason: DenialReason;
  onChange: (ticked: string[]) => void;
}

function PermissionTiles({
  serverId,
  options,
  ticked,
  denialReason,
  onChange,
}: PermissionTilesProps) {
  const unlisted = ticked.filter((name) => !options.some((option) => option.name === name));
  const all = [...options, ...unlisted.map((name) => ({ name, description: '' }))];
  const groups = PERMISSION_GROUPS.map((group) => ({
    group,
    inGroup: all.filter((option) => permissionGroup(option.name) === group),
  })).filter(({ inGroup }) => inGroup.length > 0);
  const grouped = groups.length > 1;

  return (
    <div className="space-y-4 px-4 py-3">
      {groups.map(({ group, inGroup }) => {
        const tiles = (
          <div
            key={group}
            role="group"
            aria-label={grouped ? group : undefined}
            className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3"
          >
            {inGroup.map(({ name, description }) => {
              const selected = ticked.includes(name);
              const reason = denialReason(serverId, name);
              return (
                <ToggleTile
                  key={name}
                  mono
                  label={name}
                  description={description}
                  warning={reason}
                  selected={selected}
                  disabled={!selected && reason !== null}
                  onToggle={() =>
                    onChange(
                      selected ? ticked.filter((other) => other !== name) : [...ticked, name]
                    )
                  }
                />
              );
            })}
          </div>
        );
        return grouped ? (
          <Section key={group} title={group}>
            {tiles}
          </Section>
        ) : (
          tiles
        );
      })}
    </div>
  );
}

interface PermissionScopeEditorProps {
  savedEntries: ScopeEntry[];
  permissions: PermissionOption[];
  accountWidePermissions?: PermissionOption[];
  servers: ServerOption[];
  allowAllServers: boolean;
  presets: PermissionPreset[];
  denialReason: DenialReason;
  onSave: (entries: ScopeEntry[]) => Promise<unknown>;
  emptyDescription: string;
}

interface SaveError {
  message: string;
  failures: { entry: ScopeEntry; message: string }[];
}

export function PermissionScopeEditor({
  savedEntries,
  permissions,
  accountWidePermissions = [],
  servers,
  allowAllServers,
  presets,
  denialReason,
  onSave,
  emptyDescription,
}: PermissionScopeEditorProps) {
  const savedDraft = () =>
    draftFromEntries(
      savedEntries,
      accountWidePermissions.map((permission) => permission.name)
    );
  const [draft, setDraft] = useState(savedDraft);
  const [presetNotes, setPresetNotes] = useState<Record<string, string>>({});
  const [saveError, setSaveError] = useState<SaveError | null>(null);
  const [saving, setSaving] = useState(false);

  const desired = entriesFromDraft(draft);
  const { added, removed } = diffEntries(savedEntries, desired);
  const pending = added.length + removed.length;
  const dirty = pending > 0;
  const errors = cardErrors(draft.cards, !allowAllServers);
  const hasErrors = Object.keys(errors).length > 0;

  const blocker = useBlocker({
    shouldBlockFn: () => dirty,
    enableBeforeUnload: () => dirty,
    withResolver: true,
  });

  const serverLabel = (serverId: number | null) =>
    serverId === null
      ? 'All servers'
      : (servers.find((server) => server.id === serverId)?.name ?? `Server #${serverId}`);

  const setCards = (update: (cards: ScopeCard[]) => ScopeCard[]) =>
    setDraft((prev) => ({ ...prev, cards: update(prev.cards) }));
  const patchCard = (id: string, patch: Partial<ScopeCard>) =>
    setCards((cards) => cards.map((card) => (card.id === id ? { ...card, ...patch } : card)));
  const addCard = () =>
    setCards((cards) => [
      ...cards,
      newScopeCard(allowAllServers ? null : (servers[0]?.id ?? null)),
    ]);

  const choosePreset = (card: ScopeCard, presetId: string) => {
    const preset = presets.find((candidate) => candidate.id === presetId);
    if (!preset) return;
    const offered = permissions.map((permission) => permission.name);
    const { card: filled, skipped } = applyPreset(card, preset, offered, denialReason);
    patchCard(card.id, { permissions: filled.permissions });
    const names = skipped.map((skip) => `${skip.permission} (${skip.reason})`).join(', ');
    setPresetNotes((prev) => ({ ...prev, [card.id]: names && `Skipped: ${names}` }));
  };

  const discard = () => {
    setDraft(savedDraft);
    setPresetNotes({});
    setSaveError(null);
  };

  const save = async () => {
    setSaving(true);
    setSaveError(null);
    try {
      await onSave(desired);
      setPresetNotes({});
    } catch (error) {
      setSaveError({
        message: messageFromApiError(error, 'Failed to save permissions'),
        failures: failedEntryMessages(fieldErrorsFromApiError(error), desired),
      });
    } finally {
      setSaving(false);
    }
  };

  const showAccountWide = accountWidePermissions.length > 0;
  const nothingToShow = draft.cards.length === 0 && !showAccountWide;

  return (
    <div className="space-y-3">
      {showAccountWide && (
        <section
          aria-label="Account-wide (admin)"
          className="surface-panel overflow-hidden rounded-lg"
        >
          <div className="border-b px-4 py-3 section-divider">
            <h3 className="text-base font-medium text-strong">Account-wide (admin)</h3>
            <p className="mt-1 text-sm text-subtle">
              Admin permissions apply to the whole installation, not to a server or stack.
            </p>
          </div>
          <PermissionTiles
            serverId={null}
            options={accountWidePermissions}
            ticked={draft.accountWide}
            denialReason={denialReason}
            onChange={(accountWide) => setDraft((prev) => ({ ...prev, accountWide }))}
          />
        </section>
      )}

      {draft.cards.map((card) => {
        const place = `${serverLabel(card.serverId)}, stacks ${card.stackPattern}`;
        const serverMissing = card.serverId === null && !allowAllServers;
        const unlistedServer =
          card.serverId !== null && !servers.some((server) => server.id === card.serverId);
        return (
          <section
            key={card.id}
            aria-label={place}
            className="surface-panel overflow-hidden rounded-lg"
          >
            <div className="flex flex-wrap items-start gap-3 border-b px-4 py-3 section-divider">
              <div className="min-w-[10rem] flex-1">
                <SelectField
                  label="Server"
                  value={card.serverId ?? ''}
                  error={serverMissing ? errors[card.id] : undefined}
                  onChange={(id) => patchCard(card.id, { serverId: id === '' ? null : Number(id) })}
                >
                  {allowAllServers && <option value="">All servers</option>}
                  {serverMissing && <option value="">Choose a server</option>}
                  {unlistedServer && (
                    <option value={card.serverId ?? ''}>{serverLabel(card.serverId)}</option>
                  )}
                  {servers.map((server) => (
                    <option key={server.id} value={server.id}>
                      {server.name}
                    </option>
                  ))}
                </SelectField>
              </div>
              <div className="min-w-[10rem] flex-1">
                <TextField
                  label="Stack pattern"
                  mono
                  placeholder="prod-*"
                  value={card.stackPattern}
                  error={serverMissing ? undefined : errors[card.id]}
                  onChange={(stackPattern) => patchCard(card.id, { stackPattern })}
                />
              </div>
              {presets.length > 0 && (
                <div className="min-w-[10rem]">
                  <SelectField
                    label="Preset"
                    value=""
                    onChange={(presetId) => choosePreset(card, presetId)}
                  >
                    <option value="">Choose a preset</option>
                    {presets.map((preset) => (
                      <option key={preset.id} value={preset.id}>
                        {preset.label}
                      </option>
                    ))}
                  </SelectField>
                </div>
              )}
              <Button
                tone="danger"
                icon={TrashIcon}
                aria-label={`Remove ${place}`}
                className="sm:mt-8"
                onClick={() => setCards((cards) => cards.filter((other) => other.id !== card.id))}
              >
                Remove
              </Button>
            </div>
            {presetNotes[card.id] && (
              <p className="px-4 pt-3 text-sm text-muted">{presetNotes[card.id]}</p>
            )}
            <PermissionTiles
              serverId={card.serverId}
              options={permissions}
              ticked={card.permissions}
              denialReason={denialReason}
              onChange={(ticked) => patchCard(card.id, { permissions: ticked })}
            />
          </section>
        );
      })}

      {nothingToShow ? (
        <EmptyState
          icon={ShieldCheckIcon}
          title="No permissions"
          description={emptyDescription}
          variant="info"
          action={{ label: 'Add scope', onClick: addCard }}
        />
      ) : (
        <Button icon={PlusIcon} onClick={addCard}>
          Add scope
        </Button>
      )}

      {saveError && (
        <Banner tone="danger">
          <p className="font-medium">{saveError.message}</p>
          <ul className="mt-2 list-disc pl-5 empty:hidden">
            {saveError.failures.map(({ entry, message }) => (
              <li key={entryKey(entry)}>
                {`${entry.permission} on ${serverLabel(entry.serverId)} (stacks ${entry.stackPattern}): ${message}`}
              </li>
            ))}
          </ul>
        </Banner>
      )}

      {dirty && (
        <div className="sticky bottom-0 z-10 flex flex-wrap items-center justify-between gap-3 rounded-lg px-4 py-3 surface-panel">
          <p className="text-sm text-standard">
            Unsaved changes: <span className="font-medium text-success">{`+${added.length}`}</span>{' '}
            <span className="font-medium text-danger">{`\u2212${removed.length}`}</span>
            {hasErrors && <span className="ml-2 text-danger">Fix the marked cards to save.</span>}
          </p>
          <div className="flex gap-3">
            <Button onClick={discard} disabled={saving}>
              Discard
            </Button>
            <Button
              tone="primary"
              onClick={() => void save()}
              disabled={hasErrors}
              pending={saving}
            >
              Save
            </Button>
          </div>
        </div>
      )}

      <ConfirmationModal
        isOpen={blocker.status === 'blocked'}
        onClose={() => blocker.reset?.()}
        onConfirm={() => blocker.proceed?.()}
        title="Unsaved changes"
        message={`Leave the page and discard ${countOf(pending, 'unsaved change')}?`}
        confirmText="Discard and leave"
        variant="warning"
      />
    </div>
  );
}
