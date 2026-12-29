import type { ReactNode } from 'react';
import { PlusIcon } from '@heroicons/react/24/outline';
import { Banner } from './Banner';
import { Breadcrumb, type BreadcrumbItem } from './Breadcrumb';
import { Button } from './Button';
import { EmptyState } from './EmptyState';
import { LoadingSpinner } from './LoadingSpinner';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import { messageFromApiError } from '../utils/api-errors';
import { cn } from '../utils/cn';
import { theme } from '../theme';

interface AdminPageProps {
  title: string;
  description?: ReactNode;
  breadcrumb?: BreadcrumbItem[];
  action?: { label: string; onClick: () => void };
  extraActions?: ReactNode;
  query?: { isLoading: boolean; error: unknown; data: unknown; refetch: () => unknown };
  error?: string | null;
  children: ReactNode;
}

export function AdminPage({
  title,
  description,
  breadcrumb,
  action,
  extraActions,
  query,
  error,
  children,
}: AdminPageProps) {
  useDocumentTitle(title);
  return (
    <div className="h-full overflow-auto">
      <div className="px-4 py-6 sm:px-6 lg:px-8">
        {breadcrumb && <Breadcrumb items={breadcrumb} homeHref={breadcrumb[0].href} />}
        <div
          className={cn(
            'flex flex-wrap items-center justify-between gap-3',
            description ? 'mb-2' : 'mb-6'
          )}
        >
          <h1 className={cn('text-2xl font-bold sm:text-3xl', theme.text.strong)}>{title}</h1>
          <div className="flex flex-wrap gap-2">
            {extraActions}
            {action && (
              <Button tone="primary" icon={PlusIcon} onClick={action.onClick}>
                {action.label}
              </Button>
            )}
          </div>
        </div>
        {description && <p className={cn('mb-4 text-sm', theme.text.muted)}>{description}</p>}
        {error && (
          <Banner tone="danger" className="mb-4">
            {error}
          </Banner>
        )}
        {query?.isLoading ? (
          <LoadingSpinner size="lg" text="Loading..." />
        ) : query && query.data === undefined ? (
          <EmptyState
            variant="error"
            title={`${title} could not be loaded`}
            description={messageFromApiError(query.error, 'The server did not answer.')}
            action={{ label: 'Try Again', onClick: () => void query.refetch() }}
          />
        ) : (
          children
        )}
      </div>
    </div>
  );
}
