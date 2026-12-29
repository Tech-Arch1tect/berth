import { useState } from 'react';
import { FormModal } from '../../../../shared/components/FormModal';
import { TextField } from '../../../../shared/components/TextField';
import { serviceNameError } from '../../utils/serviceNames';

interface RenameServiceDialogProps {
  name: string;
  dependents: string[];
  takenNames: string[];
  onRename: (newName: string) => void;
  onClose: () => void;
}

export function RenameServiceDialog({
  name,
  dependents,
  takenNames,
  onRename,
  onClose,
}: RenameServiceDialogProps) {
  const [newName, setNewName] = useState(name);
  const [submitted, setSubmitted] = useState(false);
  const error = serviceNameError(newName.trim(), takenNames);

  return (
    <FormModal
      isOpen
      title="Rename Service"
      size="sm"
      onClose={onClose}
      onSubmit={() => {
        setSubmitted(true);
        if (!error) onRename(newName.trim());
      }}
      pending={false}
      error={null}
      submitLabel="Rename Service"
      intro={
        dependents.length > 0
          ? `The dependency on ${name} in ${dependents.join(', ')} will be updated.`
          : undefined
      }
    >
      <TextField
        label="New Service Name"
        mono
        value={newName}
        onChange={setNewName}
        error={submitted ? error : undefined}
      />
    </FormModal>
  );
}
