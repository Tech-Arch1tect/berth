import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { useAuth } from '../../../shared/auth/auth-context';
import { Banner } from '../../../shared/components/Banner';
import { AuthCard, AuthForm, AuthLink } from '../components/AuthCard';
import { CodeField } from '../components/CodeField';

export default function TOTPVerify() {
  const navigate = useNavigate();
  const { totpPending, verifyTOTP } = useAuth();
  const [code, setCode] = useState('');
  const verify = useMutation({
    mutationFn: () => verifyTOTP(code),
    onSuccess: () => void navigate({ to: '/' }),
  });

  return (
    <AuthCard title="Two-Factor Authentication">
      {totpPending ? (
        <AuthForm
          request={verify}
          failure="Could not check the code. Please try again."
          submitLabel="Verify Code"
          pendingLabel="Verifying..."
        >
          <CodeField value={code} onChange={setCode} />
        </AuthForm>
      ) : (
        <Banner tone="info">
          No sign-in is waiting for a code. Sign in with your password first.
        </Banner>
      )}
      <AuthLink to="/auth/login">Back to sign in</AuthLink>
    </AuthCard>
  );
}
