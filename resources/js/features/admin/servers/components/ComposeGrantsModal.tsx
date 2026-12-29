import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { PlusIcon, TrashIcon } from '@heroicons/react/24/outline';
import { Banner } from '../../../../shared/components/Banner';
import { Button } from '../../../../shared/components/Button';
import { FormModal } from '../../../../shared/components/FormModal';
import { CheckboxField, TextAreaField } from '../../../../shared/components/TextField';
import { cn } from '../../../../shared/utils/cn';
import { theme } from '../../../../shared/theme';
import { messageFromApiError } from '../../../../shared/utils/api-errors';
import {
  getGetApiV1AdminServersServeridComposeGrantsQueryKey,
  putApiV1AdminServersServeridStacksStacknameComposeGrants,
} from '../../../../api/generated/compose-grants/compose-grants';
import type { StackStatus, Violation } from '../../../../api/generated/models';
import {
  GRANT_TYPES,
  applyViolation,
  canGrantDirectly,
  draftFromGrants,
  grantLabel,
  grantsFromDraft,
  type GrantType,
  type GrantsDraft,
} from '../composeGrants';

interface ComposeGrantsModalProps {
  serverid: number;
  stack: StackStatus;
  onClose: () => void;
}

const NOT_ACCEPTED = "This server's agent does not accept this grant type (COMPOSE_GRANT_TYPES).";

const violationText = (violation: Violation) =>
  [violation.service && `service ${violation.service}`, `${violation.key} "${violation.value}"`]
    .filter(Boolean)
    .join(': ');

export function ComposeGrantsModal({ serverid, stack, onClose }: ComposeGrantsModalProps) {
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState<GrantsDraft>(() => draftFromGrants(stack.grants));
  const save = useMutation({
    mutationFn: () =>
      putApiV1AdminServersServeridStacksStacknameComposeGrants(
        serverid,
        stack.name,
        grantsFromDraft(draft)
      ),
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: getGetApiV1AdminServersServeridComposeGrantsQueryKey(serverid),
      });
      onClose();
    },
  });
  const accepted = (kind: string) => stack.ceiling.includes(kind);

  const change = (values: Partial<GrantsDraft>) =>
    setDraft((current) => ({ ...current, ...values }));
  const setHostPath = (index: number, values: Partial<GrantsDraft['hostPaths'][number]>) =>
    change({
      hostPaths: draft.hostPaths.map((grant, i) => (i === index ? { ...grant, ...values } : grant)),
    });

  const violationNote = ({ reason, grant }: Violation) => {
    if (reason) return reason;
    if (!grant) return 'Cannot be granted';
    const needs = `Needs the ${grantLabel(grant)} grant`;
    return accepted(grant) ? needs : `${needs}, which this server's agent does not accept`;
  };

  const field = ({ kind, label, description }: GrantType) => {
    const disabled = !accepted(kind);
    const common = {
      label,
      disabled,
      hint: disabled ? `${description} ${NOT_ACCEPTED}` : description,
    };
    if (kind === 'docker_socket') {
      return (
        <CheckboxField
          key={kind}
          {...common}
          value={draft.dockerSocket}
          onChange={(dockerSocket) => change({ dockerSocket })}
        />
      );
    }
    if (kind === 'privileged') {
      return (
        <CheckboxField
          key={kind}
          {...common}
          value={draft.privileged}
          onChange={(privileged) => change({ privileged })}
        />
      );
    }
    if (kind === 'host_paths') {
      return (
        <fieldset key={kind} disabled={disabled}>
          <legend className={theme.forms.label}>{label}</legend>
          <div className="space-y-2">
            {draft.hostPaths.map((grant, index) => (
              <div key={index} className="flex flex-wrap items-center gap-2">
                <input
                  aria-label={`Host path ${index + 1}`}
                  value={grant.path}
                  onChange={(event) => setHostPath(index, { path: event.target.value })}
                  placeholder="/srv/media"
                  className={cn('min-w-0 flex-1 font-mono text-sm', theme.forms.input)}
                />
                <CheckboxField
                  label="Read-only"
                  value={grant.readOnly}
                  onChange={(readOnly) => setHostPath(index, { readOnly })}
                />
                <Button
                  tone="danger"
                  icon={TrashIcon}
                  onClick={() =>
                    change({ hostPaths: draft.hostPaths.filter((_, i) => i !== index) })
                  }
                  aria-label={`Remove host path ${grant.path || index + 1}`}
                >
                  Remove
                </Button>
              </div>
            ))}
            <Button
              icon={PlusIcon}
              onClick={() =>
                change({ hostPaths: [...draft.hostPaths, { path: '', readOnly: true }] })
              }
            >
              Add host path
            </Button>
          </div>
          <p className={cn('mt-1 text-xs', theme.text.subtle)}>{common.hint}</p>
        </fieldset>
      );
    }
    return (
      <TextAreaField
        key={kind}
        {...common}
        rows={2}
        mono
        value={draft.lists[kind]}
        onChange={(value) => change({ lists: { ...draft.lists, [kind]: value } })}
      />
    );
  };

  return (
    <FormModal
      isOpen
      onClose={onClose}
      onSubmit={() => save.mutate()}
      pending={save.isPending}
      error={save.error && messageFromApiError(save.error, 'The grants could not be saved')}
      title={`Host access for ${stack.name}`}
      size="lg"
      intro="Grants let this stack's compose file reach outside the stack. Saving replaces every grant of the stack; the change is audited."
      submitLabel="Save"
    >
      {stack.load_error && <Banner tone="warning">{stack.load_error}</Banner>}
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
                    {violationNote(violation)}
                  </span>
                </span>
                {canGrantDirectly(violation, stack.ceiling) && (
                  <Button
                    onClick={() => setDraft((current) => applyViolation(current, violation))}
                    aria-label={`Grant ${violation.value}`}
                  >
                    Grant
                  </Button>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
      {GRANT_TYPES.map(field)}
    </FormModal>
  );
}
