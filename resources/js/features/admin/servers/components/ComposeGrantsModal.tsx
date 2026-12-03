import React, { useState } from 'react';
import { PlusIcon, TrashIcon } from '@heroicons/react/24/outline';
import { Modal } from '../../../../shared/components/Modal';
import { cn } from '../../../../shared/utils/cn';
import { theme } from '../../../../shared/theme';
import { messageFromApiError } from '../../../../shared/utils/api-errors';
import { usePutApiV1AdminServersServeridStacksStacknameComposeGrants } from '../../../../api/generated/compose-grants/compose-grants';
import type { StackStatus, Violation } from '../../../../api/generated/models';
import {
  GRANT_TYPES,
  applyViolation,
  canGrantDirectly,
  draftFromGrants,
  grantsFromDraft,
  type GrantType,
  type GrantsDraft,
  type ListKind,
} from '../composeGrants';

const grantLabel = (kind: string) => GRANT_TYPES.find((type) => type.kind === kind)?.label ?? kind;

interface ComposeGrantsModalProps {
  serverid: number;
  stack: StackStatus;
  onClose: () => void;
  onSaved: () => void;
}

const violationText = (violation: Violation) =>
  [violation.service && `service ${violation.service}`, `${violation.key} "${violation.value}"`]
    .filter(Boolean)
    .join(': ');

export function ComposeGrantsModal({ serverid, stack, onClose, onSaved }: ComposeGrantsModalProps) {
  const [draft, setDraft] = useState<GrantsDraft>(() => draftFromGrants(stack.grants));
  const [error, setError] = useState<string | null>(null);
  const save = usePutApiV1AdminServersServeridStacksStacknameComposeGrants();
  const accepted = (kind: string) => stack.ceiling.includes(kind);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await save.mutateAsync({ serverid, stackname: stack.name, data: grantsFromDraft(draft) });
      onSaved();
    } catch (saveError) {
      setError(messageFromApiError(saveError, 'The grants could not be saved'));
    }
  };

  const setList = (kind: ListKind, value: string) =>
    setDraft((current) => ({ ...current, lists: { ...current.lists, [kind]: value } }));

  const setHostPath = (index: number, change: Partial<GrantsDraft['hostPaths'][number]>) =>
    setDraft((current) => ({
      ...current,
      hostPaths: current.hostPaths.map((grant, i) =>
        i === index ? { ...grant, ...change } : grant
      ),
    }));

  const notAccepted = (
    <p className={cn('mt-1 text-xs', theme.text.subtle)}>
      This server&apos;s agent does not accept this grant type (COMPOSE_GRANT_TYPES).
    </p>
  );

  const field = (type: GrantType) => {
    const disabled = !accepted(type.kind);
    const id = `grant-${type.kind}`;
    if (type.kind === 'docker_socket' || type.kind === 'privileged') {
      const checked = type.kind === 'docker_socket' ? draft.dockerSocket : draft.privileged;
      return (
        <div key={type.kind}>
          <label htmlFor={id} className="flex min-h-[44px] items-start gap-3">
            <input
              id={id}
              type="checkbox"
              checked={checked}
              disabled={disabled}
              onChange={(e) =>
                setDraft((current) =>
                  type.kind === 'docker_socket'
                    ? { ...current, dockerSocket: e.target.checked }
                    : { ...current, privileged: e.target.checked }
                )
              }
              className="mt-1 h-4 w-4"
            />
            <span>
              <span className={theme.forms.label}>{type.label}</span>
              <span className={cn('block text-xs', theme.text.muted)}>{type.description}</span>
            </span>
          </label>
          {disabled && notAccepted}
        </div>
      );
    }
    if (type.kind === 'host_paths') {
      return (
        <fieldset key={type.kind} disabled={disabled}>
          <legend className={theme.forms.label}>{type.label}</legend>
          <p className={cn('text-xs', theme.text.muted)}>{type.description}</p>
          <div className="mt-2 space-y-2">
            {draft.hostPaths.map((grant, index) => (
              <div key={index} className="flex flex-wrap items-center gap-2">
                <input
                  aria-label={`Host path ${index + 1}`}
                  value={grant.path}
                  onChange={(e) => setHostPath(index, { path: e.target.value })}
                  placeholder="/srv/media"
                  className={cn('min-w-0 flex-1 font-mono text-sm', theme.forms.input)}
                />
                <label
                  className={cn(
                    'inline-flex min-h-[44px] items-center gap-2 text-sm',
                    theme.text.standard
                  )}
                >
                  <input
                    type="checkbox"
                    checked={grant.readOnly}
                    onChange={(e) => setHostPath(index, { readOnly: e.target.checked })}
                    className="h-4 w-4"
                  />
                  Read-only
                </label>
                <button
                  type="button"
                  onClick={() =>
                    setDraft((current) => ({
                      ...current,
                      hostPaths: current.hostPaths.filter((_, i) => i !== index),
                    }))
                  }
                  aria-label={`Remove host path ${grant.path || index + 1}`}
                  className={cn(
                    'inline-flex min-h-[44px] items-center text-sm',
                    theme.buttons.danger
                  )}
                >
                  <TrashIcon className="h-4 w-4 mr-1.5" />
                  Remove
                </button>
              </div>
            ))}
            <button
              type="button"
              onClick={() =>
                setDraft((current) => ({
                  ...current,
                  hostPaths: [...current.hostPaths, { path: '', readOnly: true }],
                }))
              }
              className={cn(
                'inline-flex min-h-[44px] items-center text-sm',
                theme.buttons.secondary
              )}
            >
              <PlusIcon className="h-4 w-4 mr-1.5" />
              Add host path
            </button>
          </div>
          {disabled && notAccepted}
        </fieldset>
      );
    }
    const kind = type.kind as ListKind;
    return (
      <div key={kind}>
        <label htmlFor={id} className={theme.forms.label}>
          {type.label}
        </label>
        <p className={cn('text-xs', theme.text.muted)}>{type.description}</p>
        <textarea
          id={id}
          rows={2}
          value={draft.lists[kind]}
          disabled={disabled}
          onChange={(e) => setList(kind, e.target.value)}
          className={cn('mt-1 font-mono text-sm disabled:opacity-50', theme.forms.input)}
        />
        {disabled && notAccepted}
      </div>
    );
  };

  return (
    <Modal
      isOpen
      onClose={onClose}
      title={`Host access for ${stack.name}`}
      size="lg"
      footer={
        <div className="flex justify-end gap-3">
          <button type="button" onClick={onClose} className={theme.buttons.secondary}>
            Cancel
          </button>
          <button
            type="submit"
            form="compose-grants-form"
            disabled={save.isPending}
            className={cn(theme.buttons.primary, 'disabled:opacity-50')}
          >
            {save.isPending ? 'Saving...' : 'Save'}
          </button>
        </div>
      }
    >
      <form id="compose-grants-form" onSubmit={submit} className="space-y-5">
        <p className={cn('text-sm', theme.text.muted)}>
          Grants let this stack&apos;s compose file reach outside the stack. Saving replaces every
          grant of the stack; the change is audited.
        </p>
        {error && (
          <div
            className={cn(
              'p-4 rounded-md border',
              theme.intent.danger.surface,
              theme.intent.danger.border
            )}
          >
            <p className={cn('text-sm', theme.intent.danger.textStrong)}>{error}</p>
          </div>
        )}
        {stack.load_error && (
          <div
            className={cn(
              'p-4 rounded-md border',
              theme.intent.warning.surface,
              theme.intent.warning.border
            )}
          >
            <p className={cn('text-sm', theme.intent.warning.textStrong)}>{stack.load_error}</p>
          </div>
        )}
        {stack.violations.length > 0 && (
          <div>
            <h3 className={cn('text-sm font-medium', theme.text.strong)}>Refused by the policy</h3>
            <ul className="mt-2 space-y-2">
              {stack.violations.map((violation, index) => (
                <li
                  key={index}
                  className={cn(
                    'flex flex-wrap items-center justify-between gap-2 rounded-md border p-3',
                    theme.intent.danger.border
                  )}
                >
                  <span className="min-w-0">
                    <span className={cn('block font-mono text-sm break-all', theme.text.standard)}>
                      {violationText(violation)}
                    </span>
                    <span className={cn('block text-xs', theme.text.muted)}>
                      {violation.reason ??
                        (violation.grant
                          ? accepted(violation.grant)
                            ? `Needs the ${grantLabel(violation.grant)} grant`
                            : `Needs the ${grantLabel(violation.grant)} grant, which this server's agent does not accept`
                          : 'Cannot be granted')}
                    </span>
                  </span>
                  {canGrantDirectly(violation, stack.ceiling) && (
                    <button
                      type="button"
                      onClick={() => setDraft((current) => applyViolation(current, violation))}
                      aria-label={`Grant ${violation.value}`}
                      className={cn(
                        'inline-flex min-h-[44px] items-center text-sm',
                        theme.buttons.secondary
                      )}
                    >
                      Grant
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}
        {GRANT_TYPES.map(field)}
      </form>
    </Modal>
  );
}
