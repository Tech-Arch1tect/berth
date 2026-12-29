import { useId, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { AdminPage } from '../../../../shared/components/AdminPage';
import { Banner } from '../../../../shared/components/Banner';
import { Button } from '../../../../shared/components/Button';
import { ConfirmationModal } from '../../../../shared/components/ConfirmationModal';
import { Modal } from '../../../../shared/components/Modal';
import { Tabs } from '../../../../shared/components/Tabs';
import { TextField } from '../../../../shared/components/TextField';
import { useDeleteConfirm } from '../../../../shared/hooks/useDeleteConfirm';
import { messageFromApiError } from '../../../../shared/utils/api-errors';
import { downloadBlob } from '../../../../shared/utils/download';
import { theme } from '../../../../shared/theme';
import { useAuth } from '../../../../shared/auth/auth-context';
import {
  postApiV1AdminMigrationExport,
  postApiV1AdminMigrationImport,
} from '../../../../api/generated/admin/admin';
import type { ImportData, ImportSummary } from '../../../../api/generated/models';

const EXPORTED = [
  'Users with their passwords and two-factor secrets, roles and permissions',
  'Servers with their access tokens, backup passwords and agent certificate records',
  'The agent certificate authority with its private keys',
  'Registry credentials and S3 buckets',
  'API keys, monitoring tokens, notification destinations and schedules',
  'Not included: operation logs, scan results, audit logs and the backups themselves',
];

const REPLACED = [
  'Everything an export contains is replaced by what is in the file',
  'Operation logs, scan results and schedule history are deleted. The security audit log is kept',
  'Everyone is signed out, and API keys that are not in the file stop working',
  'Schedules arrive paused, so two Berth servers do not both run them',
  'Berth restarts, which closes open terminals and stops following running operations',
  'Export this Berth server first if you may want its data back',
];

const SUMMARY: [keyof ImportSummary, string][] = [
  ['users_imported', 'Users'],
  ['roles_imported', 'Roles'],
  ['permissions_imported', 'Permissions'],
  ['totp_secrets_imported', 'Two-factor secrets'],
  ['servers_imported', 'Servers'],
  ['registry_credentials_imported', 'Registry credentials'],
  ['s3_buckets_imported', 'S3 buckets'],
  ['api_keys_imported', 'API keys'],
  ['monitoring_tokens_imported', 'Monitoring tokens'],
  ['notification_destinations_imported', 'Notification destinations'],
  ['scheduled_jobs_imported', 'Schedules'],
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
      `Replace the whole setup of this Berth server with the contents of "${backup.name}"? Everyone is signed out, including you.`,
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
  const { logout } = useAuth();

  return (
    <>
      <AdminPage
        title="Data Migration"
        description="Move a whole Berth setup, including its credentials, to another Berth server."
      >
        <Tabs
          tabs={[
            { id: 'export', label: 'Export Data' },
            { id: 'import', label: 'Import Data' },
          ]}
          activeTab={activeTab}
          onTabChange={setActiveTab}
        >
          {activeTab === 'export' ? <ExportForm /> : <ImportForm onImported={setResult} />}
        </Tabs>
      </AdminPage>

      {result && (
        <Modal
          isOpen
          onClose={() => void logout()}
          title="Import Complete"
          size="lg"
          closeOnOverlayClick={false}
          footer={
            <Button tone="primary" onClick={() => void logout()}>
              Go to sign in
            </Button>
          }
        >
          <div className="space-y-4">
            <Banner tone="success">
              <Points
                title="Imported"
                points={SUMMARY.map(([key, label]) => `${label}: ${result.summary[key]}`)}
              />
            </Banner>
            <Banner tone="info">
              Berth is restarting. Sign in with an account from the imported file. Schedules are
              paused until you resume them.
            </Banner>
          </div>
        </Modal>
      )}
    </>
  );
}
