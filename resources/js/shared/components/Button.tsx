import type { ButtonHTMLAttributes, ComponentType } from 'react';
import { cn } from '../utils/cn';
import { theme } from '../theme';

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  tone?: 'primary' | 'secondary' | 'danger' | 'warning';
  icon?: ComponentType<{ className?: string }>;
  pending?: boolean;
  pendingLabel?: string;
}

export function Button({
  tone = 'secondary',
  icon: Icon,
  pending = false,
  pendingLabel = 'Saving...',
  disabled,
  className,
  children,
  ...rest
}: ButtonProps) {
  return (
    <button
      type="button"
      {...rest}
      disabled={disabled || pending}
      className={cn('min-h-[44px]', theme.buttons[tone], className)}
    >
      {Icon && <Icon className="h-4 w-4" />}
      {pending ? pendingLabel : children}
    </button>
  );
}
