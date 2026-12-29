import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { postApiV1AuthPasswordReset } from '../../../api/generated/auth/auth';
import { Banner } from '../../../shared/components/Banner';
import { TextField } from '../../../shared/components/TextField';
import { fieldErrorsFromApiError } from '../../../shared/utils/api-errors';
import { AuthCard, AuthForm, AuthLink } from '../components/AuthCard';

export default function PasswordReset() {
  const [email, setEmail] = useState('');
  const reset = useMutation({
    mutationFn: () => postApiV1AuthPasswordReset({ email }),
    onSuccess: () => setEmail(''),
  });

  return (
    <AuthCard
      title="Reset your password"
      description="Enter your email address and we'll send you a link to reset your password."
    >
      <AuthForm
        request={reset}
        failure="Could not request a password reset. Please try again."
        submitLabel="Send reset link"
        pendingLabel="Sending..."
      >
        {reset.isSuccess && (
          <Banner tone="success">If that account exists, a reset link has been sent.</Banner>
        )}
        <TextField
          label="Email address"
          name="email"
          type="email"
          autoComplete="email"
          required
          value={email}
          onChange={setEmail}
          error={fieldErrorsFromApiError(reset.error).email}
        />
      </AuthForm>
      <AuthLink to="/auth/login">Back to sign in</AuthLink>
    </AuthCard>
  );
}
