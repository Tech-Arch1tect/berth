import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { useAuth } from '../../../shared/auth/auth-context';
import { TextField } from '../../../shared/components/TextField';
import { codeFromApiError, fieldErrorsFromApiError } from '../../../shared/utils/api-errors';
import { AuthCard, AuthForm, AuthLink } from '../components/AuthCard';
import { ResendVerification } from '../components/ResendVerification';

export default function Login() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const signIn = useMutation({
    mutationFn: () => login({ username, password }),
    onSuccess: ({ totpRequired }) =>
      void navigate({ to: totpRequired ? '/auth/totp/verify' : '/' }),
  });
  const errors = fieldErrorsFromApiError(signIn.error);

  return (
    <AuthCard title="Sign in to your account">
      <AuthForm
        request={signIn}
        failure="Login failed. Check your username and password."
        submitLabel="Sign in"
        pendingLabel="Signing in..."
      >
        <TextField
          label="Username"
          name="username"
          autoComplete="username"
          required
          value={username}
          onChange={setUsername}
          error={errors.username}
        />
        <TextField
          label="Password"
          name="password"
          type="password"
          autoComplete="current-password"
          required
          value={password}
          onChange={setPassword}
          error={errors.password}
        />
      </AuthForm>
      {codeFromApiError(signIn.error) === 'email_not_verified' && <ResendVerification />}
      <AuthLink to="/auth/password-reset">Forgot your password?</AuthLink>
    </AuthCard>
  );
}
