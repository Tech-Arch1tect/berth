import { Link } from '@tanstack/react-router';
import {
  getGetApiV1TotpStatusQueryKey,
  postApiV1TotpDisable,
  useGetApiV1TotpStatus,
} from '../../../api/generated/totp/totp';
import { useAuth } from '../../../shared/auth/auth-context';
import { AdminPage } from '../../../shared/components/AdminPage';
import { Banner } from '../../../shared/components/Banner';
import { Button } from '../../../shared/components/Button';
import { FormModal } from '../../../shared/components/FormModal';
import { TextField } from '../../../shared/components/TextField';
import { useFormModal } from '../../../shared/hooks/useFormModal';
import { messageFromApiError } from '../../../shared/utils/api-errors';
import { cn } from '../../../shared/utils/cn';
import { CodeField } from '../components/CodeField';

const longDate = (value: string) =>
  new Date(value).toLocaleDateString('en-GB', { year: 'numeric', month: 'long', day: 'numeric' });

const panel = 'rounded-lg p-6 surface-panel';
const heading = 'text-lg font-semibold text-strong';

export default function Profile() {
  const { user } = useAuth();
  const statusQuery = useGetApiV1TotpStatus();
  const enabled = statusQuery.data?.data?.enabled;
  const disable = useFormModal({
    empty: { password: '', code: '' },
    save: (form) => postApiV1TotpDisable(form),
    invalidate: [getGetApiV1TotpStatusQueryKey()],
    failure: 'Failed to disable two-factor authentication',
  });

  if (!user) return null;

  const details = [
    ['Username', user.username],
    ['Email', user.email],
    ['Member since', longDate(user.created_at)],
    ['Last updated', longDate(user.updated_at ?? user.created_at)],
  ];

  return (
    <AdminPage title="Profile">
      <div className="space-y-6">
        <section className={panel}>
          <h2 className={heading}>User Information</h2>
          <dl className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
            {details.map(([label, value]) => (
              <div key={label}>
                <dt className="text-sm font-medium text-muted">{label}</dt>
                <dd className="mt-1 break-words text-strong">{value}</dd>
              </div>
            ))}
          </dl>
        </section>
        <section className={panel}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className={heading}>Two-Factor Authentication</h2>
            {enabled !== undefined && (
              <span className={cn('tag', enabled ? 'tag-success' : 'tag-danger')}>
                {enabled ? 'Enabled' : 'Disabled'}
              </span>
            )}
          </div>
          <p className="mb-4 mt-1 text-sm text-muted">
            Ask for a code from your authenticator app each time you sign in.
          </p>
          {enabled === undefined && statusQuery.error !== null && (
            <Banner tone="danger" className="mb-4">
              {messageFromApiError(
                statusQuery.error,
                'Two-factor status could not be loaded. The server did not answer.'
              )}
            </Banner>
          )}
          {enabled ? (
            <Button tone="danger" onClick={disable.openCreate}>
              Disable 2FA
            </Button>
          ) : enabled === false ? (
            <Link to="/auth/totp/setup" className="min-h-[44px] button-primary">
              Enable 2FA
            </Link>
          ) : (
            <Button
              pending={statusQuery.isFetching}
              pendingLabel="Loading..."
              onClick={() => void statusQuery.refetch()}
            >
              Try Again
            </Button>
          )}
        </section>
      </div>
      <FormModal
        {...disable.modal}
        title="Disable Two-Factor Authentication"
        size="sm"
        submitLabel="Disable 2FA"
        submitTone="danger"
        pendingLabel="Disabling..."
      >
        <Banner tone="warning">
          Signing in will need only your password once two-factor authentication is off.
        </Banner>
        <TextField
          label="Current password"
          type="password"
          autoComplete="current-password"
          required
          {...disable.field('password')}
        />
        <CodeField {...disable.field('code')} />
      </FormModal>
    </AdminPage>
  );
}
