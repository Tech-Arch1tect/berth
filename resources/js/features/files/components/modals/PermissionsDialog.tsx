import { useState } from 'react';
import type { ChmodRequest, FileEntry } from '../../../../api/generated/models';
import { FormModal } from '../../../../shared/components/FormModal';
import { CheckboxField, TextField } from '../../../../shared/components/TextField';
import { cn } from '../../../../shared/utils/cn';
import { theme } from '../../../../shared/theme';
import { useDialogSubmit } from '../../hooks/useDialogSubmit';
import { modeProblem, octalFromListing } from '../../utils/permissions';

interface PermissionsDialogProps {
  entry: FileEntry;
  onChange: (request: ChmodRequest) => Promise<void>;
  onClose: () => void;
}

const WHO = ['Owner', 'Group', 'Others'];
const RIGHTS = [
  ['Read', 4],
  ['Write', 2],
  ['Execute', 1],
] as const;

export function PermissionsDialog({ entry, onChange, onClose }: PermissionsDialogProps) {
  const [mode, setMode] = useState(() => octalFromListing(entry.mode));
  const [recursive, setRecursive] = useState(false);
  const digits = WHO.map((_, index) => Number(mode[index] ?? 0) & 7);
  const modal = useDialogSubmit(
    () => onChange({ path: entry.path, mode, recursive }),
    onClose,
    'The permissions could not be changed'
  );
  return (
    <FormModal
      {...modal}
      title="Change Permissions"
      size="sm"
      intro={entry.path}
      invalid={!mode || Boolean(modeProblem(mode))}
      submitLabel="Change Permissions"
    >
      <TextField
        label="Permissions"
        mono
        maxLength={3}
        value={mode}
        onChange={setMode}
        error={modeProblem(mode)}
        hint="Three digits, for example 644 or 755"
      />
      <table className={cn('w-full text-sm', theme.text.standard)}>
        <thead>
          <tr>
            <td />
            {RIGHTS.map(([right]) => (
              <th key={right} scope="col" className="font-medium">
                {right}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {WHO.map((who, index) => (
            <tr key={who}>
              <th scope="row" className="text-left font-medium">
                {who}
              </th>
              {RIGHTS.map(([right, bit]) => (
                <td key={right}>
                  <label className="flex min-h-[44px] items-center justify-center">
                    <input
                      type="checkbox"
                      aria-label={`${who}: ${right}`}
                      checked={(digits[index] & bit) !== 0}
                      onChange={() =>
                        setMode(
                          digits.map((digit, at) => (at === index ? digit ^ bit : digit)).join('')
                        )
                      }
                      className={theme.forms.checkbox}
                    />
                  </label>
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {entry.is_directory && (
        <CheckboxField
          label="Apply recursively"
          hint="Everything inside gets these permissions. Folders can also be opened by everyone who may read them."
          value={recursive}
          onChange={setRecursive}
        />
      )}
    </FormModal>
  );
}
