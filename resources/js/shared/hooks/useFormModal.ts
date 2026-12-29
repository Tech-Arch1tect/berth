import { useState } from 'react';
import { useMutation, useQueryClient, type QueryKey } from '@tanstack/react-query';
import { fieldErrorsFromApiError, messageFromApiError } from '../utils/api-errors';

interface FormModalOptions<Form, Row, Saved> {
  empty: Form;
  toForm?: (row: Row) => Form;
  save: (form: Form, editing: Row | null) => Promise<Saved>;
  onSaved?: (saved: Saved) => void;
  invalidate: QueryKey[];
  failure: string;
}

export function useFormModal<Form extends object, Row = never, Saved = unknown>({
  empty,
  toForm,
  save,
  onSaved,
  invalidate,
  failure,
}: FormModalOptions<Form, Row, Saved>) {
  const queryClient = useQueryClient();
  const [isOpen, setIsOpen] = useState(false);
  const [editing, setEditing] = useState<Row | null>(null);
  const [form, setForm] = useState(empty);

  const close = () => {
    setIsOpen(false);
    setEditing(null);
    setForm(empty);
  };

  const mutation = useMutation({
    mutationFn: () => save(form, editing),
    onSuccess: (saved) => {
      close();
      onSaved?.(saved);
      invalidate.forEach((queryKey) => void queryClient.invalidateQueries({ queryKey }));
    },
  });

  const open = (row: Row | null, values: Form) => {
    mutation.reset();
    setEditing(row);
    setForm(values);
    setIsOpen(true);
  };

  const errors = fieldErrorsFromApiError(mutation.error);

  return {
    editing,
    form,
    openCreate: () => open(null, empty),
    openEdit: (row: Row) => open(row, toForm ? toForm(row) : empty),
    field: <Key extends keyof Form & string>(key: Key) => ({
      value: form[key],
      onChange: (value: Form[Key]) => setForm((current) => ({ ...current, [key]: value })),
      error: errors[key],
    }),
    modal: {
      isOpen,
      onClose: close,
      onSubmit: () => mutation.mutate(),
      pending: mutation.isPending,
      error: mutation.error ? messageFromApiError(mutation.error, failure) : null,
    },
  };
}
