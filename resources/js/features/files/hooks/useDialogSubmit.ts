import { useMutation } from '@tanstack/react-query';
import { messageFromApiError } from '../../../shared/utils/api-errors';

export function useDialogSubmit(
  submit: () => Promise<unknown>,
  onClose: () => void,
  failure: string
) {
  const mutation = useMutation({ mutationFn: submit, onSuccess: onClose });
  return {
    isOpen: true,
    onClose,
    onSubmit: () => mutation.mutate(),
    pending: mutation.isPending,
    error: mutation.error ? messageFromApiError(mutation.error, failure) : null,
  };
}
