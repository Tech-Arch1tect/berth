import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { useNavigate, useSearch } from '@tanstack/react-router';
import { postApiV1AuthPasswordResetConfirm } from '../../../api/generated/auth/auth';
import { Banner } from '../../../shared/components/Banner';
import { TextField } from '../../../shared/components/TextField';
import { fieldErrorsFromApiError } from '../../../shared/utils/api-errors';
import { showToast } from '../../../shared/utils/toast';
import { AuthCard, AuthForm, AuthLink } from '../components/AuthCard';

export default function PasswordResetConfirm() {
  const navigate = useNavigate();
  const { token } = useSearch({ strict: false }) as { token?: string };
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [mismatch, setMismatch] = useState(false);
  const reset = useMutation({
    mutationFn: (resetToken: string) =>
      postApiV1AuthPasswordResetConfirm({
        token: resetToken,
        password,
        password_confirmation: confirmation,
      }),
    onSuccess: () => {
      showToast.success('Password reset successfully. Please sign in with your new password.');
      void navigate({ to: '/auth/login' });
    },
  });
  const errors = fieldErrorsFromApiError(reset.error);

  return (
    <AuthCard title="Choose a new password">
      {token ? (
        <AuthForm
          request={{
            ...reset,
            mutate: () => {
              setMismatch(password !== confirmation);
              if (password === confirmation) reset.mutate(token);
            },
          }}
          failure="Could not reset your password. The link may have expired."
          submitLabel="Reset password"
          pendingLabel="Resetting..."
        >
          <TextField
            label="New password"
            name="password"
            type="password"
            autoComplete="new-password"
            required
            value={password}
            onChange={setPassword}
            error={errors.password}
          />
          <TextField
            label="Confirm new password"
            name="password_confirm"
            type="password"
            autoComplete="new-password"
            required
            value={confirmation}
            onChange={setConfirmation}
            error={mismatch ? 'Passwords do not match' : errors.password_confirmation}
          />
        </AuthForm>
      ) : (
        <Banner tone="danger">This password reset link is incomplete.</Banner>
      )}
      <AuthLink to="/auth/password-reset">Request a new link</AuthLink>
      <AuthLink to="/auth/login">Back to sign in</AuthLink>
    </AuthCard>
  );
}
