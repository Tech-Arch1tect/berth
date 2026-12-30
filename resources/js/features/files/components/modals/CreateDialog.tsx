import { useState } from 'react';
import { FormModal } from '../../../../shared/components/FormModal';
import { TextField } from '../../../../shared/components/TextField';
import { useDialogSubmit } from '../../hooks/useDialogSubmit';
import { useNewEntryAttributes } from '../../hooks/useNewEntryAttributes';
import type { FileAttributes } from '../../types';
import { modeProblem } from '../../utils/permissions';
import { AttributeFields } from './AttributeFields';

interface CreateDialogProps {
  isFolder: boolean;
  directory: string;
  onCreate: (name: string, attributes: FileAttributes) => Promise<void>;
  onClose: () => void;
}

export function CreateDialog({ isFolder, directory, onCreate, onClose }: CreateDialogProps) {
  const [name, setName] = useState('');
  const { attributes, edit } = useNewEntryAttributes(directory, isFolder);
  const kind = isFolder ? 'Folder' : 'File';
  const modal = useDialogSubmit(
    () => onCreate(name, attributes),
    onClose,
    `The ${kind.toLowerCase()} could not be created`
  );
  return (
    <FormModal
      {...modal}
      title={`New ${kind}`}
      size="sm"
      intro={`In /${directory}`}
      invalid={!name.trim() || Boolean(modeProblem(attributes.mode))}
      submitLabel={`Create ${kind}`}
      pendingLabel="Creating..."
    >
      <TextField
        label="Name"
        value={name}
        onChange={setName}
        placeholder={isFolder ? 'my-folder' : 'my-file.txt'}
      />
      <AttributeFields value={attributes} onChange={edit} />
    </FormModal>
  );
}
