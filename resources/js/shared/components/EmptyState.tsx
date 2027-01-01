import React from 'react';
import { cn } from '../utils/cn';

export interface EmptyStateProps {
  icon?: React.ComponentType<{ className?: string }>;
  title: string;
  description?: string;
  action?: {
    label: string;
    onClick: () => void;
  };
  secondaryAction?: {
    label: string;
    onClick: () => void;
  };
  variant?: 'default' | 'error' | 'warning' | 'info';
  size?: 'sm' | 'md' | 'lg';
}

export const EmptyState: React.FC<EmptyStateProps> = ({
  icon: Icon,
  title,
  description,
  action,
  secondaryAction,
  variant = 'default',
  size = 'md',
}) => {
  const sizeClasses = {
    sm: 'py-8',
    md: 'py-12',
    lg: 'py-16',
  };

  const iconSizeClasses = {
    sm: 'h-12 w-12',
    md: 'h-16 w-16',
    lg: 'h-20 w-20',
  };

  const variantClasses = {
    default: 'text-strong',
    error: 'text-danger-strong',
    warning: 'text-warning-strong',
    info: 'text-info-strong',
  };

  return (
    <div className={cn('text-center', sizeClasses[size])}>
      {Icon && (
        <div className="relative mb-6">
          <div className="absolute inset-0 flex items-center justify-center">
            <div className={cn('rounded-full opacity-50 empty-aura', iconSizeClasses[size])} />
          </div>
          <div className="relative">
            <div className="icon-empty mx-auto">
              <Icon className={cn(iconSizeClasses[size], variantClasses[variant])} />
            </div>
          </div>
        </div>
      )}

      <h3 className="text-xl font-semibold mb-2 text-strong">{title}</h3>

      {description && <p className="mb-6 max-w-md mx-auto text-muted">{description}</p>}

      {(action || secondaryAction) && (
        <div className="flex flex-wrap justify-center gap-3">
          {action && (
            <button onClick={action.onClick} className="button-primary">
              {action.label}
            </button>
          )}
          {secondaryAction && (
            <button onClick={secondaryAction.onClick} className="button-secondary">
              {secondaryAction.label}
            </button>
          )}
        </div>
      )}
    </div>
  );
};
