import { useId, type ReactNode } from 'react';
import { Banner } from './Banner';
import { Button } from './Button';
import { Modal, type ModalProps } from './Modal';
import { cn } from '../utils/cn';
import { theme } from '../theme';

interface FormModalProps extends Pick<ModalProps, 'isOpen' | 'title' | 'size'> {
  onClose: () => void;
  onSubmit: () => void;
  pending: boolean;
  invalid?: boolean;
  error: string | null;
  submitLabel: string;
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
  pendingLabel,
  intro,
  children,
  ...modal
}: FormModalProps) {
  const formId = useId();
  return (
    <Modal
      {...modal}
      onClose={onClose}
      showCloseButton={!pending}
      closeOnOverlayClick={!pending}
      footer={
        <>
          <Button onClick={onClose} disabled={pending}>
            Cancel
          </Button>
          <Button
            type="submit"
            form={formId}
            tone="primary"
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
        {error && <Banner tone="danger">{error}</Banner>}
        {children}
      </form>
    </Modal>
  );
}
