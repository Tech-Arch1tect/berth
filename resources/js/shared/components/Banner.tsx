import type { ReactNode } from 'react';
import { cn } from '../utils/cn';
import { theme } from '../theme';

interface BannerProps {
  tone: 'danger' | 'warning' | 'info' | 'success';
  className?: string;
  children: ReactNode;
}

const ROLES = { danger: 'alert', success: 'status', warning: undefined, info: undefined };

export function Banner({ tone, className, children }: BannerProps) {
  const { surface, border, textStrong } = theme.intent[tone];
  return (
    <div
      role={ROLES[tone]}
      className={cn('rounded-md border p-4 text-sm', surface, border, textStrong, className)}
    >
      {children}
    </div>
  );
}
