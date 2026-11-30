import { useState } from 'react';
import { useBlocker } from '@tanstack/react-router';
import { PlusIcon, ShieldCheckIcon, TrashIcon } from '@heroicons/react/24/outline';
import { cn } from '../utils/cn';
import { theme } from '../theme';
import { ConfirmationModal } from './ConfirmationModal';
import { EmptyState } from './EmptyState';
import { fieldErrorsFromApiError, messageFromApiError } from '../utils/api-errors';
import {
  PERMISSION_GROUPS,
  applyPreset,
  cardErrors,
  diffEntries,
  draftFromEntries,
  entriesFromDraft,
  failedEntryMessages,
  newScopeCard,
  permissionGroup,
  stackPatternError,
} from '../utils/permissionScopes';
import type {
  DenialReason,
  PermissionPreset,
  ScopeCard,
  ScopeDraft,
  ScopeEntry,
} from '../utils/permissionScopes';

export interface PermissionOption {
  name: string;
  description: string;
}

export interface ServerOption {
  id: number;
  name: string;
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
  const accountWideNames = accountWidePermissions.map((permission) => permission.name);
  const [draft, setDraft] = useState<ScopeDraft>(() =>
    draftFromEntries(savedEntries, accountWideNames)
  );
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

  const updateCard = (id: string, update: (card: ScopeCard) => ScopeCard) =>
    setDraft((prev) => ({
      ...prev,
      cards: prev.cards.map((card) => (card.id === id ? update(card) : card)),
    }));

  const toggle = (list: string[], permission: string) =>
    list.includes(permission) ? list.filter((name) => name !== permission) : [...list, permission];

  const addCard = () =>
    setDraft((prev) => ({
      ...prev,
      cards: [...prev.cards, newScopeCard(allowAllServers ? null : (servers[0]?.id ?? null))],
    }));

  const removeCard = (id: string) =>
    setDraft((prev) => ({ ...prev, cards: prev.cards.filter((card) => card.id !== id) }));

  const choosePreset = (card: ScopeCard, presetId: string) => {
    const preset = presets.find((candidate) => candidate.id === presetId);
    if (!preset) return;
    const result = applyPreset(
      card,
      preset,
      permissions.map((permission) => permission.name),
      denialReason
    );
    updateCard(card.id, () => result.card);
    setPresetNotes((prev) => ({
      ...prev,
      [card.id]:
        result.skipped.length === 0
          ? ''
          : `Skipped: ${result.skipped.map((skip) => `${skip.permission} (${skip.reason})`).join(', ')}`,
    }));
  };

  const discard = () => {
    setDraft(draftFromEntries(savedEntries, accountWideNames));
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

  const renderTiles = (
    idPrefix: string,
    serverId: number | null,
    options: PermissionOption[],
    ticked: string[],
    onToggle: (permission: string) => void
  ) => {
    const offered = options.map((option) => option.name);
    const all = [
      ...options,
      ...ticked
        .filter((name) => !offered.includes(name))
        .map((name) => ({ name, description: '' })),
    ];
    const groups = PERMISSION_GROUPS.map((group) => ({
      group,
      inGroup: all.filter((option) => permissionGroup(option.name) === group),
    })).filter(({ inGroup }) => inGroup.length > 0);
    return groups.map(({ group, inGroup }) => {
      const headingId = groups.length > 1 ? `${idPrefix}-${group}` : undefined;
      return (
        <div key={group}>
          {headingId && (
            <h4
              id={headingId}
              className={cn(
                'mb-2 text-xs font-semibold uppercase tracking-wide',
                theme.text.subtle
              )}
            >
              {group}
            </h4>
          )}
          <div
            role="group"
            aria-labelledby={headingId}
            className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3"
          >
            {inGroup.map((option) => {
              const isTicked = ticked.includes(option.name);
              const reason = denialReason(serverId, option.name);
              const locked = !isTicked && reason !== null;
              return (
                <button
                  key={option.name}
                  type="button"
                  aria-pressed={isTicked}
                  disabled={locked}
                  title={reason ?? option.description}
                  onClick={() => onToggle(option.name)}
                  className={cn(
                    'min-h-[44px]',
                    theme.selectable.tileBase,
                    isTicked ? theme.selectable.tileActive : theme.selectable.tileInactive,
                    locked ? theme.selectable.tileDisabled : 'cursor-pointer'
                  )}
                >
                  <span className="block font-mono text-xs font-medium break-words">
                    {option.name}
                  </span>
                  {option.description && (
                    <span className="mt-1 block text-xs opacity-70">{option.description}</span>
                  )}
                  {reason && (
                    <span className={cn('mt-1 block text-xs', theme.text.warning)}>{reason}</span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      );
    });
  };

  const showAccountWide = accountWidePermissions.length > 0;
  const nothingToShow = draft.cards.length === 0 && !showAccountWide;

  return (
    <div className="space-y-3">
      {showAccountWide && (
        <section
          aria-label="Account-wide (admin)"
          className={cn(
            theme.surface.panel,
            'overflow-hidden rounded-lg border border-slate-200 dark:border-slate-700'
          )}
        >
          <div className={cn('border-b px-4 py-3', theme.cards.sectionDivider)}>
            <h3 className={cn('text-base font-medium', theme.text.strong)}>Account-wide (admin)</h3>
            <p className={cn('mt-1 text-sm', theme.text.subtle)}>
              Admin permissions apply to the whole installation, not to a server or stack.
            </p>
          </div>
          <div className="space-y-4 px-4 py-3">
            {renderTiles('account-wide', null, accountWidePermissions, draft.accountWide, (name) =>
              setDraft((prev) => ({ ...prev, accountWide: toggle(prev.accountWide, name) }))
            )}
          </div>
        </section>
      )}

      {nothingToShow ? (
        <EmptyState
          icon={ShieldCheckIcon}
          title="No permissions"
          description={emptyDescription}
          variant="info"
          action={{ label: 'Add scope', onClick: addCard }}
        />
      ) : (
        draft.cards.map((card) => {
          const knownServer =
            card.serverId === null || servers.some((server) => server.id === card.serverId);
          const patternInvalid = stackPatternError(card.stackPattern) !== null;
          return (
            <section
              key={card.id}
              aria-label={`${serverLabel(card.serverId)}, stacks ${card.stackPattern}`}
              className={cn(
                theme.surface.panel,
                'overflow-hidden rounded-lg border border-slate-200 dark:border-slate-700'
              )}
            >
              <div
                className={cn(
                  'flex flex-wrap items-end gap-3 border-b px-4 py-3',
                  theme.cards.sectionDivider
                )}
              >
                <div className="min-w-[10rem] flex-1">
                  <label htmlFor={`${card.id}-server`} className={theme.forms.label}>
                    Server
                  </label>
                  <select
                    id={`${card.id}-server`}
                    value={card.serverId ?? ''}
                    onChange={(e) =>
                      updateCard(card.id, (prev) => ({
                        ...prev,
                        serverId: e.target.value === '' ? null : Number(e.target.value),
                      }))
                    }
                    className={cn('mt-1 w-full', theme.forms.select)}
                  >
                    {allowAllServers ? (
                      <option value="">All servers</option>
                    ) : (
                      card.serverId === null && <option value="">Choose a server</option>
                    )}
                    {!knownServer && card.serverId !== null && (
                      <option value={card.serverId}>{serverLabel(card.serverId)}</option>
                    )}
                    {servers.map((server) => (
                      <option key={server.id} value={server.id}>
                        {server.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="min-w-[10rem] flex-1">
                  <label htmlFor={`${card.id}-pattern`} className={theme.forms.label}>
                    Stack pattern
                  </label>
                  <input
                    id={`${card.id}-pattern`}
                    type="text"
                    value={card.stackPattern}
                    onChange={(e) =>
                      updateCard(card.id, (prev) => ({ ...prev, stackPattern: e.target.value }))
                    }
                    aria-invalid={patternInvalid}
                    className={cn(
                      'mt-1 w-full font-mono text-sm',
                      theme.forms.input,
                      patternInvalid && 'border-red-500!'
                    )}
                    placeholder="prod-*"
                  />
                </div>
                {presets.length > 0 && (
                  <div className="min-w-[10rem]">
                    <label htmlFor={`${card.id}-preset`} className={theme.forms.label}>
                      Preset
                    </label>
                    <select
                      id={`${card.id}-preset`}
                      value=""
                      onChange={(e) => choosePreset(card, e.target.value)}
                      className={cn('mt-1 w-full', theme.forms.select)}
                    >
                      <option value="">Choose a preset</option>
                      {presets.map((preset) => (
                        <option key={preset.id} value={preset.id}>
                          {preset.label}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => removeCard(card.id)}
                  aria-label={`Remove ${serverLabel(card.serverId)}, stacks ${card.stackPattern}`}
                  className={cn(
                    'inline-flex min-h-[44px] items-center text-sm',
                    theme.buttons.danger
                  )}
                >
                  <TrashIcon className="mr-1.5 h-4 w-4" />
                  Remove
                </button>
              </div>
              {errors[card.id] && (
                <p className={cn('px-4 pt-3 text-sm', theme.text.danger)}>{errors[card.id]}</p>
              )}
              {presetNotes[card.id] && (
                <p className={cn('px-4 pt-3 text-sm', theme.text.muted)}>{presetNotes[card.id]}</p>
              )}
              <div className="space-y-4 px-4 py-3">
                {renderTiles(card.id, card.serverId, permissions, card.permissions, (name) =>
                  updateCard(card.id, (prev) => ({
                    ...prev,
                    permissions: toggle(prev.permissions, name),
                  }))
                )}
              </div>
            </section>
          );
        })
      )}

      {!nothingToShow && (
        <button
          type="button"
          onClick={addCard}
          className={cn('inline-flex min-h-[44px] items-center text-sm', theme.buttons.secondary)}
        >
          <PlusIcon className="mr-1.5 h-4 w-4" />
          Add scope
        </button>
      )}

      {saveError && (
        <div
          role="alert"
          className={cn(
            'rounded-lg border p-4',
            theme.intent.danger.surface,
            theme.intent.danger.border
          )}
        >
          <p className={cn('text-sm font-medium', theme.intent.danger.textStrong)}>
            {saveError.message}
          </p>
          {saveError.failures.length > 0 && (
            <ul className={cn('mt-2 list-disc pl-5 text-sm', theme.intent.danger.textStrong)}>
              {saveError.failures.map(({ entry, message }) => (
                <li key={`${entry.serverId ?? '*'}|${entry.stackPattern}|${entry.permission}`}>
                  {`${entry.permission} on ${serverLabel(entry.serverId)} (stacks ${entry.stackPattern}): ${message}`}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {dirty && (
        <div
          className={cn(
            'sticky bottom-0 z-10 flex flex-wrap items-center justify-between gap-3 rounded-lg border px-4 py-3 shadow-lg',
            theme.surface.panel,
            'border-slate-200 dark:border-slate-700'
          )}
        >
          <p className={cn('text-sm', theme.text.standard)}>
            Unsaved changes:{' '}
            <span className={cn('font-medium', theme.text.success)}>+{added.length}</span>{' '}
            <span className={cn('font-medium', theme.text.danger)}>
              {'\u2212'}
              {removed.length}
            </span>
            {hasErrors && (
              <span className={cn('ml-2', theme.text.danger)}>Fix the marked cards to save.</span>
            )}
          </p>
          <div className="flex gap-3">
            <button
              type="button"
              onClick={discard}
              disabled={saving}
              className={cn(theme.buttons.secondary, 'disabled:opacity-50')}
            >
              Discard
            </button>
            <button
              type="button"
              onClick={() => void save()}
              disabled={saving || hasErrors}
              className={cn(theme.buttons.primary, 'disabled:opacity-50')}
            >
              {saving ? 'Saving...' : 'Save'}
            </button>
          </div>
        </div>
      )}

      <ConfirmationModal
        isOpen={blocker.status === 'blocked'}
        onClose={() => blocker.reset?.()}
        onConfirm={() => blocker.proceed?.()}
        title="Unsaved changes"
        message={`Leave the page and discard ${pending} unsaved ${pending === 1 ? 'change' : 'changes'}?`}
        confirmText="Discard and leave"
        variant="warning"
      />
    </div>
  );
}
