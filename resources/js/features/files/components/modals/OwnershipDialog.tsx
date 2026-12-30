import { useState } from 'react';
import type { ChownRequest, FileEntry } from '../../../../api/generated/models';
import { FormModal } from '../../../../shared/components/FormModal';
import { CheckboxField, TextField } from '../../../../shared/components/TextField';
import { useDialogSubmit } from '../../hooks/useDialogSubmit';

interface OwnershipDialogProps {
  entry: FileEntry;
  onChange: (request: ChownRequest) => Promise<void>;
  onClose: () => void;
}

const current = (name?: string, id?: number) =>
  `Currently ${name ? `${name} (${id})` : (id ?? 'unknown')}. Leave empty to keep it.`;

export function OwnershipDialog({ entry, onChange, onClose }: OwnershipDialogProps) {
  const [owner, setOwner] = useState(String(entry.owner_id ?? ''));
  const [group, setGroup] = useState(String(entry.group_id ?? ''));
  const [recursive, setRecursive] = useState(false);
  const modal = useDialogSubmit(
    () =>
      onChange({
        path: entry.path,
        owner_id: owner ? Number(owner) : undefined,
        group_id: group ? Number(group) : undefined,
        recursive,
      }),
    onClose,
    'The owner could not be changed'
  );
  return (
    <FormModal
      {...modal}
      title="Change Ownership"
      size="sm"
      intro={entry.path}
      invalid={!owner && !group}
      submitLabel="Change Ownership"
    >
      <TextField
        label="Owner ID"
        type="number"
        min={0}
        value={owner}
        onChange={setOwner}
        hint={current(entry.owner, entry.owner_id)}
      />
      <TextField
        label="Group ID"
        type="number"
        min={0}
        value={group}
        onChange={setGroup}
        hint={current(entry.group, entry.group_id)}
      />
      {entry.is_directory && (
        <CheckboxField
          label="Apply recursively"
          hint="Changes all files and folders inside this folder too"
          value={recursive}
          onChange={setRecursive}
        />
      )}
    </FormModal>
  );
}
