import { useState } from 'react';
import { useNavigate, type ErrorComponentProps } from '@tanstack/react-router';
import {
  ExclamationTriangleIcon,
  LockClosedIcon,
  MagnifyingGlassIcon,
} from '@heroicons/react/24/outline';
import { EmptyState, type EmptyStateProps } from '../components/EmptyState';
import { LoadingSpinner } from '../components/LoadingSpinner';
import { useDocumentTitle } from '../hooks/useDocumentTitle';

function ErrorPage(props: Pick<EmptyStateProps, 'icon' | 'title' | 'description' | 'action'>) {
  const navigate = useNavigate();
  const dashboard = { label: 'Dashboard', onClick: () => void navigate({ to: '/' }) };
  useDocumentTitle(props.title);
  return (
    <div role="alert" className="h-full overflow-auto break-words p-4">
      <EmptyState
        {...props}
        variant="error"
        size="lg"
        action={props.action ?? dashboard}
        secondaryAction={props.action && dashboard}
      />
    </div>
  );
}

const STYLE_MISSING = /^Unable to preload CSS/;
const SCRIPT_MISSING =
  /^(Failed to fetch dynamically imported|error loading dynamically imported|Importing a) module/;

function reloadOnce({ message }: Error) {
  const key = `berth_reload:${message}`;
  if (sessionStorage.getItem(key)) return false;
  sessionStorage.setItem(key, '1');
  window.location.reload();
  return true;
}

export function PageError({ error }: ErrorComponentProps) {
  const [reloading] = useState(() => STYLE_MISSING.test(error.message) && reloadOnce(error));
  if (reloading) return <LoadingSpinner size="lg" text="Loading..." />;

  const fileMissing = STYLE_MISSING.test(error.message) || SCRIPT_MISSING.test(error.message);
  return (
    <ErrorPage
      icon={ExclamationTriangleIcon}
      title={fileMissing ? 'This page could not be loaded' : 'This page has crashed'}
      description={
        fileMissing
          ? 'Berth was probably updated while this tab was open, or the connection was lost. Reload to try again.'
          : error.message
      }
      action={{ label: 'Reload', onClick: () => window.location.reload() }}
    />
  );
}

export const PageNotFound = () => (
  <ErrorPage
    icon={MagnifyingGlassIcon}
    title="Page not found"
    description="Nothing exists at this address."
  />
);

export const AdminOnly = () => (
  <ErrorPage
    icon={LockClosedIcon}
    title="Access Denied"
    description="Only administrators can open this page."
  />
);
