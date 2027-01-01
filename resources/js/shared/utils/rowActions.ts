import type { ComponentProps } from 'react';
import { PencilSquareIcon, TrashIcon } from '@heroicons/react/24/outline';
import type { Button } from '../components/Button';

export interface RowAction extends Pick<
  ComponentProps<typeof Button>,
  'icon' | 'tone' | 'disabled' | 'title' | 'pending' | 'pendingLabel'
> {
  label: string;
  onClick: () => void;
}

export const editAction = (onClick: () => void): RowAction => ({
  label: 'Edit',
  icon: PencilSquareIcon,
  onClick,
});

export const deleteAction = (onClick: () => void, label = 'Delete'): RowAction => ({
  label,
  icon: TrashIcon,
  tone: 'danger',
  onClick,
});
