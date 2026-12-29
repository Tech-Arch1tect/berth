import React, { useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import { XMarkIcon } from '@heroicons/react/24/outline';
import { cn } from '../utils/cn';
import { theme } from '../theme';
import { useModalFocus } from '../hooks/useModalFocus';

export interface ModalProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  label?: string;
  subtitle?: string;
  children: React.ReactNode;
  size?: 'sm' | 'md' | 'lg' | 'xl' | 'full' | '2xl';
  showCloseButton?: boolean;
  closeOnOverlayClick?: boolean;
  footer?: React.ReactNode;
  headerExtra?: React.ReactNode;
  childrenHandleScroll?: boolean;
  fullScreenOnMobile?: boolean;
}

export const Modal: React.FC<ModalProps> = ({
  isOpen,
  onClose,
  title,
  label,
  subtitle,
  children,
  size = 'md',
  showCloseButton = true,
  closeOnOverlayClick = true,
  footer,
  headerExtra,
  childrenHandleScroll = false,
  fullScreenOnMobile = false,
}) => {
  const titleId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  useModalFocus(panelRef, isOpen, () => {
    if (closeOnOverlayClick) onClose();
  });

  if (!isOpen) return null;

  const sizeClasses = {
    sm: 'max-w-md',
    md: 'max-w-lg',
    lg: 'max-w-2xl',
    xl: 'max-w-4xl',
    full: 'max-w-6xl',
    '2xl': 'max-w-7xl',
  };

  const handleOverlayClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (closeOnOverlayClick && e.target === e.currentTarget) {
      onClose();
    }
  };

  const modalContent = (
    <div
      className={cn(theme.modal.overlay, fullScreenOnMobile && 'max-lg:p-0')}
      onClick={handleOverlayClick}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label={label}
        aria-labelledby={label ? undefined : titleId}
        tabIndex={-1}
        className={cn(
          'w-full mx-4 flex flex-col rounded-2xl border bg-white shadow-2xl outline-none dark:bg-zinc-900',
          'max-h-[90vh]',
          theme.containers.panel.split(' ').slice(1).join(' '),
          sizeClasses[size],
          fullScreenOnMobile &&
            'max-lg:mx-0 max-lg:h-full max-lg:max-h-full max-lg:max-w-full max-lg:rounded-none max-lg:border-0'
        )}
        onClick={(e) => e.stopPropagation()}
      >
        <div className={theme.modal.header}>
          <div>
            <h3 id={titleId} className={theme.modal.title}>
              {title}
            </h3>
            {subtitle && <p className={theme.modal.subtitle}>{subtitle}</p>}
          </div>
          <div className="flex items-center gap-3">
            {headerExtra}
            {showCloseButton && (
              <button
                type="button"
                onClick={onClose}
                className={cn(
                  theme.buttons.ghost,
                  'text-zinc-500 hover:text-zinc-700 dark:text-zinc-400 dark:hover:text-zinc-200'
                )}
                aria-label="Close modal"
              >
                <XMarkIcon className="w-6 h-6" />
              </button>
            )}
          </div>
        </div>

        <div
          className={cn(
            'flex-1 px-6 py-4',
            childrenHandleScroll ? 'overflow-hidden flex flex-col' : 'overflow-y-auto'
          )}
        >
          {children}
        </div>

        {footer && <div className={theme.modal.footer}>{footer}</div>}
      </div>
    </div>
  );

  return createPortal(modalContent, document.body);
};
