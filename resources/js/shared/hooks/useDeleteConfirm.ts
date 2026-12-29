import { useState } from 'react';
import { useMutation, useQueryClient, type QueryKey } from '@tanstack/react-query';
import { messageFromApiError } from '../utils/api-errors';

interface DeleteConfirmOptions<Item> {
  title: string;
  message: (item: Item) => string;
  confirmText?: string;
  remove: (item: Item) => Promise<unknown>;
  invalidate: QueryKey[];
  failure: string;
}

export function useDeleteConfirm<Item>({
  title,
  message,
  confirmText = 'Delete',
  remove,
  invalidate,
  failure,
}: DeleteConfirmOptions<Item>) {
  const queryClient = useQueryClient();
  const [target, setTarget] = useState<Item | null>(null);

  const mutation = useMutation({
    mutationFn: remove,
    onSuccess: () =>
      invalidate.forEach((queryKey) => void queryClient.invalidateQueries({ queryKey })),
    onSettled: () => setTarget(null),
  });

  return {
    ask: (item: Item) => {
      mutation.reset();
      setTarget(item);
    },
    error: mutation.error ? messageFromApiError(mutation.error, failure) : null,
    clearError: mutation.reset,
    dialog: {
      isOpen: target !== null,
      onClose: () => setTarget(null),
      onConfirm: () => target && mutation.mutate(target),
      title,
      message: target ? message(target) : '',
      confirmText,
      variant: 'danger' as const,
      isLoading: mutation.isPending,
    },
  };
}
