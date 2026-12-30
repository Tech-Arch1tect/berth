import { useState } from 'react';
import type { FileEntry } from '../../../../api/generated/models';
import { FormModal } from '../../../../shared/components/FormModal';
import { CheckboxField, SelectField, TextField } from '../../../../shared/components/TextField';
import { useDialogSubmit } from '../../hooks/useDialogSubmit';
import { parentOf } from '../../utils/movedPath';

interface ArchiveDialogProps {
  onStart: (options: string[]) => Promise<void>;
  onClose: () => void;
}

const listOf = (text: string) =>
  text
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);

export function CreateArchiveDialog({
  directory,
  onStart,
  onClose,
}: ArchiveDialogProps & { directory: string }) {
  const [format, setFormat] = useState('tar.gz');
  const [output, setOutput] = useState('archive.tar.gz');
  const [includes, setIncludes] = useState('');
  const [excludes, setExcludes] = useState('');
  const modal = useDialogSubmit(
    () => {
      const included = listOf(includes);
      return onStart([
        ...['--format', format, '--output', output],
        ...(included.length > 0 ? included : [directory || '.']).flatMap((path) => [
          '--include',
          path,
        ]),
        ...listOf(excludes).flatMap((pattern) => ['--exclude', pattern]),
        ...(format === 'tar.gz' ? ['--compression', 'gzip'] : []),
      ]);
    },
    onClose,
    'The archive could not be created'
  );
  return (
    <FormModal
      {...modal}
      title="Create Archive"
      size="sm"
      intro={`From /${directory}`}
      invalid={!output.trim()}
      submitLabel="Create Archive"
      pendingLabel="Starting..."
    >
      <SelectField
        label="Format"
        value={format}
        onChange={(next) => {
          setFormat(next);
          if (!output || output === `archive.${format}`) setOutput(`archive.${next}`);
        }}
      >
        <option value="zip">ZIP</option>
        <option value="tar">TAR</option>
        <option value="tar.gz">TAR.GZ</option>
      </SelectField>
      <TextField
        label="Save as"
        mono
        value={output}
        onChange={setOutput}
        hint="Path inside the stack. Only the owner of the archive can read it on the host."
      />
      <TextField
        label="Only include"
        mono
        value={includes}
        onChange={setIncludes}
        placeholder="config/app.yml, data"
        hint={`Paths inside the stack, separated by commas. Leave empty for everything in /${directory}.`}
      />
      <TextField
        label="Leave out"
        mono
        value={excludes}
        onChange={setExcludes}
        placeholder="*.log, temp*, .git"
        hint="Names or patterns to leave out of every folder, separated by commas. One with a slash is a path from the top of the stack."
      />
    </FormModal>
  );
}

export function ExtractArchiveDialog({
  archive,
  onStart,
  onClose,
}: ArchiveDialogProps & { archive: FileEntry }) {
  const parent = parentOf(archive.path);
  const [destination, setDestination] = useState(parent ? `${parent}/extracted/` : 'extracted/');
  const [overwrite, setOverwrite] = useState(false);
  const [createFolders, setCreateFolders] = useState(true);
  const modal = useDialogSubmit(
    () =>
      onStart([
        ...['--archive', archive.path],
        ...(destination ? ['--destination', destination] : []),
        ...(overwrite ? ['--overwrite'] : []),
        ...(createFolders ? ['--create-dirs'] : []),
      ]),
    onClose,
    'The archive could not be extracted'
  );
  return (
    <FormModal
      {...modal}
      title="Extract Archive"
      size="sm"
      intro={archive.path}
      submitLabel="Extract Archive"
      pendingLabel="Starting..."
    >
      <TextField
        label="Extract to"
        mono
        value={destination}
        onChange={setDestination}
        hint="Path inside the stack. Leave empty for the top folder."
      />
      <CheckboxField label="Overwrite existing files" value={overwrite} onChange={setOverwrite} />
      <CheckboxField
        label="Create missing folders"
        value={createFolders}
        onChange={setCreateFolders}
      />
    </FormModal>
  );
}
