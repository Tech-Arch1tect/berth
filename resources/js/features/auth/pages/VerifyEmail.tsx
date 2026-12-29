import { useMutation } from '@tanstack/react-query';
import { useSearch } from '@tanstack/react-router';
import { postApiV1AuthVerifyEmail } from '../../../api/generated/auth/auth';
import { Banner } from '../../../shared/components/Banner';
import { codeFromApiError } from '../../../shared/utils/api-errors';
import { AuthCard, AuthForm, AuthLink } from '../components/AuthCard';
import { ResendVerification } from '../components/ResendVerification';

export default function VerifyEmail() {
  const { token } = useSearch({ strict: false }) as { token?: string };
  const verify = useMutation({
    mutationFn: (verificationToken: string) =>
      postApiV1AuthVerifyEmail({ token: verificationToken }),
  });
  const needsNewLink =
    !token || ['expired_token', 'invalid_token'].includes(codeFromApiError(verify.error) ?? '');

  return (
    <AuthCard title="Verify Your Email">
      {verify.isSuccess ? (
        <Banner tone="success">Your email is now verified. You can sign in.</Banner>
      ) : token ? (
        <AuthForm
          request={{ ...verify, mutate: () => verify.mutate(token) }}
          failure="Could not verify your email. The link may have expired."
          submitLabel="Verify Email Address"
          pendingLabel="Verifying..."
        />
      ) : (
        <Banner tone="danger">This verification link is incomplete.</Banner>
      )}
      {needsNewLink && <ResendVerification />}
      <AuthLink to="/auth/login">Go to sign in</AuthLink>
    </AuthCard>
  );
}
