import React from 'react';
import { ExclamationTriangleIcon } from '@heroicons/react/24/outline';
import { Modal } from './Modal';
import { LoadingSpinner } from './LoadingSpinner';
import { cn } from '../utils/cn';

export interface ConfirmationModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: string;
  message: string;
  confirmText?: string;
  cancelText?: string;
  variant?: 'danger' | 'warning' | 'info';
  isLoading?: boolean;
  showWarning?: boolean;
}

export const ConfirmationModal: React.FC<ConfirmationModalProps> = ({
  isOpen,
  onClose,
  onConfirm,
  title,
  message,
  confirmText = 'Confirm',
  cancelText = 'Cancel',
  variant = 'warning',
  isLoading = false,
  showWarning = true,
}) => {
  const iconClasses = {
    danger: 'text-danger',
    warning: 'text-warning',
    info: 'text-info',
  };

  const buttonClasses = {
    danger: 'button-danger',
    warning: 'button-warning',
    info: 'button-info',
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title=""
      label={title}
      size="sm"
      showCloseButton={!isLoading}
      closeOnOverlayClick={!isLoading}
    >
      <div className="text-center">
        <ExclamationTriangleIcon className={cn('w-16 h-16 mx-auto mb-4', iconClasses[variant])} />
        <h3 className="text-lg font-medium mb-2 text-strong">{title}</h3>
        <p className="text-sm mb-2 whitespace-pre-line text-muted">{message}</p>
        {showWarning && variant === 'danger' && (
          <p className="text-sm mt-2 font-medium text-danger">This action cannot be undone.</p>
        )}

        <div className="mt-6 flex space-x-3">
          <button
            onClick={onConfirm}
            disabled={isLoading}
            className={cn(
              buttonClasses[variant],
              'flex-1',
              isLoading && 'opacity-50 cursor-not-allowed'
            )}
          >
            {isLoading ? (
              <span className="flex items-center justify-center gap-2">
                <LoadingSpinner size="sm" />
                Processing...
              </span>
            ) : (
              confirmText
            )}
          </button>
          <button
            onClick={onClose}
            disabled={isLoading}
            className={cn('button-secondary flex-1', isLoading && 'opacity-50 cursor-not-allowed')}
          >
            {cancelText}
          </button>
        </div>
      </div>
    </Modal>
  );
};
