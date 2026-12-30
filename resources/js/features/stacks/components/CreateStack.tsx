import { useNavigate } from '@tanstack/react-router';
import { PlusIcon } from '@heroicons/react/24/outline';
import {
  getGetApiV1ServersServeridStacksQueryKey,
  postApiV1ServersServeridStacks,
} from '../../../api/generated/stacks/stacks';
import { Button } from '../../../shared/components/Button';
import { FormModal } from '../../../shared/components/FormModal';
import { TextField } from '../../../shared/components/TextField';
import { useFormModal } from '../../../shared/hooks/useFormModal';

const MAX_LENGTH = 64;

const nameError = (name: string) => {
  if (!name) return undefined;
  if (name.length > MAX_LENGTH) return `Use at most ${MAX_LENGTH} characters.`;
  if (!/^[a-zA-Z0-9]/.test(name)) return 'Start with a letter or number.';
  if (!/^[a-zA-Z0-9._-]+$/.test(name)) {
    return 'Use only letters, numbers, dots, underscores and hyphens.';
  }
  return name.includes('..') ? 'Do not use two dots in a row.' : undefined;
};

export function CreateStack({ serverid }: { serverid: number }) {
  const navigate = useNavigate();
  const creation = useFormModal({
    empty: { name: '' },
    save: async ({ name }) => {
      await postApiV1ServersServeridStacks(serverid, { name });
      return name;
    },
    onSaved: (stackname) =>
      void navigate({
        to: '/servers/$serverid/stacks/$stackname',
        params: { serverid: String(serverid), stackname },
      }),
    invalidate: [getGetApiV1ServersServeridStacksQueryKey(serverid)],
    failure: 'Failed to create stack',
  });
  const field = creation.field('name');
  const error = nameError(field.value);

  return (
    <>
      <Button
        tone="primary"
        icon={PlusIcon}
        onClick={creation.openCreate}
        aria-label="Create Stack"
      >
        <span className="hidden sm:inline">Create Stack</span>
      </Button>
      <FormModal
        {...creation.modal}
        title="Create New Stack"
        size="sm"
        intro="A minimal docker-compose.yml is created. You can then change it in the Compose Editor."
        submitLabel="Create Stack"
        pendingLabel="Creating..."
        invalid={!field.value || Boolean(error)}
      >
        <TextField
          {...field}
          label="Stack name"
          placeholder="my-app"
          autoFocus
          error={error ?? field.error}
          hint="Letters, numbers, dots, underscores and hyphens."
        />
      </FormModal>
    </>
  );
}
