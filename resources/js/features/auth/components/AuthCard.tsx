import type { ReactNode } from 'react';
import { Link, type LinkProps } from '@tanstack/react-router';
import { Banner } from '../../../shared/components/Banner';
import { Button } from '../../../shared/components/Button';
import { useDocumentTitle } from '../../../shared/hooks/useDocumentTitle';
import { messageFromApiError } from '../../../shared/utils/api-errors';
import { cn } from '../../../shared/utils/cn';
import { theme } from '../../../shared/theme';

interface AuthCardProps {
  title: string;
  description?: string;
  children: ReactNode;
}

export function AuthCard({ title, description, children }: AuthCardProps) {
  useDocumentTitle(title);
  return (
    <div className={cn(theme.layout.authShell, 'flex items-center justify-center px-4 py-12')}>
      <div className={cn('w-full max-w-md space-y-6', theme.cards.auth)}>
        <div className="text-center">
          <h1 className={cn('text-2xl font-bold', theme.text.strong)}>{title}</h1>
          {description && <p className={cn('mt-2 text-sm', theme.text.muted)}>{description}</p>}
        </div>
        {children}
      </div>
    </div>
  );
}

interface AuthFormProps {
  request: { mutate: () => void; isPending: boolean; error: unknown };
  submitLabel: string;
  pendingLabel: string;
  children?: ReactNode;
}

export function AuthForm({ request, submitLabel, pendingLabel, children }: AuthFormProps) {
  return (
    <form
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (!request.isPending) request.mutate();
      }}
    >
      {request.error !== null && (
        <Banner tone="danger">
          {messageFromApiError(request.error, 'The server could not be reached. Please try again.')}
        </Banner>
      )}
      {children}
      <Button
        type="submit"
        tone="primary"
        pending={request.isPending}
        pendingLabel={pendingLabel}
        className="w-full"
      >
        {submitLabel}
      </Button>
    </form>
  );
}

export function AuthLink({ to, children }: { to: LinkProps['to']; children: string }) {
  return (
    <p className="text-center text-sm">
      <Link to={to} className={cn('font-medium transition-colors', theme.link.primary)}>
        {children}
      </Link>
    </p>
  );
}
