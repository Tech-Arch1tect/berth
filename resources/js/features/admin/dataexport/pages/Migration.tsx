import { useId, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { AdminPage } from '../../../../shared/components/AdminPage';
import { Banner } from '../../../../shared/components/Banner';
import { Button } from '../../../../shared/components/Button';
import { ConfirmationModal } from '../../../../shared/components/ConfirmationModal';
import { CopyButton } from '../../../../shared/components/CopyButton';
import { Modal } from '../../../../shared/components/Modal';
import { Tabs } from '../../../../shared/components/Tabs';
import { TextField } from '../../../../shared/components/TextField';
import { useDeleteConfirm } from '../../../../shared/hooks/useDeleteConfirm';
import { messageFromApiError } from '../../../../shared/utils/api-errors';
import { cn } from '../../../../shared/utils/cn';
import { downloadBlob } from '../../../../shared/utils/download';
import { theme } from '../../../../shared/theme';
import {
  postApiV1AdminMigrationExport,
  postApiV1AdminMigrationImport,
} from '../../../../api/generated/admin/admin';
import type { ImportData } from '../../../../api/generated/models';

const EXPORTED = [
  'All users, roles, and permissions with original IDs preserved',
  'Server configurations and access tokens with original IDs',
  'TOTP secrets for 2FA users with original IDs',
  'Role-based access control settings and relationships',
  'Encryption secret for reference (not imported)',
  'Auto-increment sequence information for proper reset',
];

const REPLACED = [
  'All users, roles, permissions, servers, and TOTP secrets will be replaced',
  'Original IDs and relationships will be preserved',
  'Auto-increment sequences will be properly reset',
  'Ensure you have a backup of current data',
  'Server agents must be reconfigured after import',
  'You will need to update your .env file with the encryption secret',
];

function Points({ title, points }: { title: string; points: string[] }) {
  return (
    <>
      <h2 className="mb-2 font-medium">{title}</h2>
      <ul className="list-disc space-y-1 pl-5">
        {points.map((point) => (
          <li key={point}>{point}</li>
        ))}
      </ul>
    </>
  );
}

function ExportForm() {
  const [password, setPassword] = useState('');
  const download = useMutation({
    mutationFn: () => postApiV1AdminMigrationExport({ password }),
    onSuccess: (backup) => {
      downloadBlob(backup, `berth-backup-${Date.now()}.json`);
      setPassword('');
    },
  });

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        download.mutate();
      }}
      className="space-y-4"
    >
      <Banner tone="info">
        <Points title="What the export contains" points={EXPORTED} />
      </Banner>
      {download.error && (
        <Banner tone="danger">{messageFromApiError(download.error, 'Export failed')}</Banner>
      )}
      <TextField
        label="Export Password"
        type="password"
        autoComplete="new-password"
        minLength={12}
        required
        hint="At least 12 characters. It encrypts the file and is needed again to import it."
        value={password}
        onChange={setPassword}
      />
      <Button type="submit" tone="primary" pending={download.isPending} pendingLabel="Exporting...">
        Export Data
      </Button>
    </form>
  );
}

function ImportForm({ onImported }: { onImported: (result: ImportData) => void }) {
  const fileId = useId();
  const [password, setPassword] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const replacement = useDeleteConfirm<File>({
    title: 'Replace All Data',
    message: (backup) =>
      `Replace every user, role, permission, server and TOTP secret on this Berth server with the contents of "${backup.name}"?`,
    confirmText: 'Replace all data',
    remove: async (backup_file) =>
      onImported((await postApiV1AdminMigrationImport({ backup_file, password })).data),
    invalidate: [],
    failure: 'Import failed',
  });

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (file) replacement.ask(file);
      }}
      className="space-y-4"
    >
      <Banner tone="warning">
        <Points title="Importing replaces all existing data" points={REPLACED} />
      </Banner>
      {replacement.error && <Banner tone="danger">{replacement.error}</Banner>}
      <div>
        <label htmlFor={fileId} className={theme.forms.label}>
          Backup File
        </label>
        <input
          id={fileId}
          type="file"
          accept=".json"
          required
          onChange={(event) => setFile(event.target.files?.[0] ?? null)}
          className={theme.forms.input}
        />
      </div>
      <TextField
        label="Decryption Password"
        type="password"
        autoComplete="off"
        required
        hint="The password used for the export."
        value={password}
        onChange={setPassword}
      />
      <Button type="submit" tone="danger">
        Import Data
      </Button>
      <ConfirmationModal {...replacement.dialog} />
    </form>
  );
}

export default function Migration() {
  const [activeTab, setActiveTab] = useState('export');
  const [result, setResult] = useState<ImportData | null>(null);
  const secretLine = `ENCRYPTION_SECRET=${result?.encryption_secret}`;

  return (
    <>
      <AdminPage
        title="Data Migration"
        description="Export and import your Berth configuration data including users, servers, roles, and permissions."
      >
        <Tabs
          tabs={[
            { id: 'export', label: 'Export Data' },
            { id: 'import', label: 'Import Data' },
          ]}
          activeTab={activeTab}
          onTabChange={setActiveTab}
        >
          {activeTab === 'export' ? (
            <ExportForm />
          ) : (
            <ImportForm key={result ? 'imported' : 'ready'} onImported={setResult} />
          )}
        </Tabs>
      </AdminPage>

      {result && (
        <Modal
          isOpen
          onClose={() => setResult(null)}
          title="Import Completed Successfully"
          size="lg"
          closeOnOverlayClick={false}
          footer={
            <Button tone="primary" onClick={() => setResult(null)}>
              Close
            </Button>
          }
        >
          <div className="space-y-4">
            <Banner tone="success">
              <Points
                title="Import Summary"
                points={[
                  `${result.summary.users_imported} users imported`,
                  `${result.summary.roles_imported} roles imported`,
                  `${result.summary.servers_imported} servers imported`,
                  `${result.summary.permissions_imported} permissions imported`,
                  `${result.summary.totp_secrets_imported} TOTP secrets imported`,
                ]}
              />
            </Banner>
            <Banner tone="warning">
              Replace the ENCRYPTION_SECRET line in Berth&apos;s .env file with this one, then
              restart Berth. This page does not show the secret again.
            </Banner>
            <div className="flex items-center gap-2">
              <code
                className={cn(
                  'min-w-0 flex-1 break-all rounded-lg p-3 text-xs',
                  theme.surface.code,
                  theme.text.standard
                )}
              >
                {secretLine}
              </code>
              <CopyButton text={secretLine} label="Copy the encryption secret line" />
            </div>
          </div>
        </Modal>
      )}
    </>
  );
}
