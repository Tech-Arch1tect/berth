import { useState } from 'react';
import { FormModal } from '../../../../shared/components/FormModal';
import { TextField } from '../../../../shared/components/TextField';
import { useDialogSubmit } from '../../hooks/useDialogSubmit';

interface NameDialogProps {
  title: string;
  initialName: string;
  problem?: (name: string) => string | undefined;
  submitLabel: string;
  pendingLabel: string;
  failure: string;
  onSubmit: (name: string) => Promise<void>;
  onClose: () => void;
}

export function NameDialog({
  title,
  initialName,
  problem,
  submitLabel,
  pendingLabel,
  failure,
  onSubmit,
  onClose,
}: NameDialogProps) {
  const [name, setName] = useState(initialName);
  const error = problem?.(name);
  const modal = useDialogSubmit(() => onSubmit(name), onClose, failure);
  return (
    <FormModal
      {...modal}
      title={title}
      size="sm"
      invalid={!name.trim() || Boolean(error)}
      submitLabel={submitLabel}
      pendingLabel={pendingLabel}
    >
      <TextField label="New name" value={name} onChange={setName} error={error} />
    </FormModal>
  );
}
