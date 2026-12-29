import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate } from '@tanstack/react-router';
import { QRCodeSVG } from 'qrcode.react';
import {
  getGetApiV1TotpStatusQueryKey,
  postApiV1TotpEnable,
  useGetApiV1TotpSetup,
} from '../../../api/generated/totp/totp';
import { AdminPage } from '../../../shared/components/AdminPage';
import { Banner } from '../../../shared/components/Banner';
import { Button } from '../../../shared/components/Button';
import { messageFromApiError } from '../../../shared/utils/api-errors';
import { cn } from '../../../shared/utils/cn';
import { theme } from '../../../shared/theme';
import { CodeField } from '../components/CodeField';

const heading = cn('mb-2 text-lg font-semibold', theme.text.strong);
const text = cn('mb-3 text-sm', theme.text.muted);

export default function TOTPSetup() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const setupQuery = useGetApiV1TotpSetup();
  const setup = setupQuery.data?.data;
  const [code, setCode] = useState('');
  const enable = useMutation({
    mutationFn: () => postApiV1TotpEnable({ code }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: getGetApiV1TotpStatusQueryKey() });
      void navigate({ to: '/profile' });
    },
  });

  return (
    <AdminPage title="Setup Two-Factor Authentication" query={setupQuery}>
      {setup && (
        <div className={cn('max-w-2xl space-y-6 rounded-lg p-6', theme.surface.panel)}>
          <section>
            <h2 className={heading}>Step 1: Scan QR Code</h2>
            <p className={text}>
              Use your authenticator app (Google Authenticator, Authy, etc.) to scan this QR code:
            </p>
            <div className="mx-auto w-fit rounded-lg bg-white p-4">
              <QRCodeSVG value={setup.qr_code_uri} size={200} />
            </div>
          </section>
          <section>
            <h2 className={heading}>Step 2: Manual Entry</h2>
            <p className={text}>Or enter this secret manually in your authenticator app:</p>
            <code
              className={cn(
                'block break-all rounded p-3 text-sm',
                theme.surface.code,
                theme.text.strong
              )}
            >
              {setup.secret}
            </code>
          </section>
          <form
            className="space-y-4"
            onSubmit={(event) => {
              event.preventDefault();
              if (!enable.isPending) enable.mutate();
            }}
          >
            <h2 className={heading}>Step 3: Verify Setup</h2>
            {enable.error && (
              <Banner tone="danger">
                {messageFromApiError(enable.error, 'Failed to enable two-factor authentication')}
              </Banner>
            )}
            <CodeField value={code} onChange={setCode} />
            <Banner tone="info">
              Keep your authenticator app secure. You will need it to sign in once two-factor
              authentication is enabled.
            </Banner>
            <div className="flex flex-wrap justify-end gap-2">
              <Link to="/profile" className={cn('min-h-[44px]', theme.buttons.secondary)}>
                Cancel
              </Link>
              <Button
                type="submit"
                tone="primary"
                pending={enable.isPending}
                pendingLabel="Verifying..."
              >
                Enable Two-Factor Auth
              </Button>
            </div>
          </form>
        </div>
      )}
    </AdminPage>
  );
}
