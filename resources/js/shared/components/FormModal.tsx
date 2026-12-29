import { useId, type ReactNode } from 'react';
import { Banner } from './Banner';
import { Button } from './Button';
import { Modal, type ModalProps } from './Modal';
import { cn } from '../utils/cn';
import { theme } from '../theme';

interface FormModalProps extends Pick<
  ModalProps,
  'isOpen' | 'title' | 'size' | 'closeOnOverlayClick'
> {
  onClose: () => void;
  onSubmit: () => void;
  pending: boolean;
  invalid?: boolean;
  error: string | null;
  submitLabel: string;
  submitTone?: 'primary' | 'danger';
  pendingLabel?: string;
  intro?: string;
  children: ReactNode;
}

export function FormModal({
  onClose,
  onSubmit,
  pending,
  invalid = false,
  error,
  submitLabel,
  submitTone = 'primary',
  pendingLabel,
  intro,
  closeOnOverlayClick = true,
  children,
  ...modal
}: FormModalProps) {
  const formId = useId();
  return (
    <Modal
      {...modal}
      onClose={onClose}
      showCloseButton={!pending}
      closeOnOverlayClick={closeOnOverlayClick && !pending}
      footer={
        <>
          <Button onClick={onClose} disabled={pending}>
            Cancel
          </Button>
          <Button
            type="submit"
            form={formId}
            tone={submitTone}
            disabled={invalid}
            pending={pending}
            pendingLabel={pendingLabel}
          >
            {submitLabel}
          </Button>
        </>
      }
    >
      <form
        id={formId}
        onSubmit={(event) => {
          event.preventDefault();
          if (!pending && !invalid) onSubmit();
        }}
        className="space-y-4"
      >
        {intro && <p className={cn('text-sm', theme.text.muted)}>{intro}</p>}
        {error && (
          <div className="sticky top-0 z-10 rounded-md bg-white dark:bg-zinc-900">
            <Banner tone="danger">{error}</Banner>
          </div>
        )}
        {children}
      </form>
    </Modal>
  );
}
