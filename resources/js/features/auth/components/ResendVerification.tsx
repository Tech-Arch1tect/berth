import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { postApiV1AuthResendVerification } from '../../../api/generated/auth/auth';
import { Banner } from '../../../shared/components/Banner';
import { TextField } from '../../../shared/components/TextField';
import { fieldErrorsFromApiError } from '../../../shared/utils/api-errors';
import { AuthForm } from './AuthCard';

export function ResendVerification() {
  const [email, setEmail] = useState('');
  const resend = useMutation({
    mutationFn: () => postApiV1AuthResendVerification({ email }),
    onSuccess: () => setEmail(''),
  });

  return (
    <AuthForm
      request={resend}
      failure="Could not request a verification email. Please try again."
      submitLabel="Resend verification email"
      pendingLabel="Sending..."
    >
      {resend.isSuccess && (
        <Banner tone="success">
          If that account exists and needs verification, an email is on the way.
        </Banner>
      )}
      <TextField
        label="Email address"
        name="email"
        type="email"
        autoComplete="email"
        required
        value={email}
        onChange={setEmail}
        error={fieldErrorsFromApiError(resend.error).email}
      />
    </AuthForm>
  );
}
