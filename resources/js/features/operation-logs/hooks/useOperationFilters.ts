import { useState } from 'react';
import { useAddressState } from '../../../shared/hooks/useAddressState';
import { useDebounced } from '../../../shared/hooks/useDebounced';
import type { OperationFilters } from '../filters';

export const PAGE_SIZE = 25;

export function useOperationFilters() {
  const [filters, setFilters] = useAddressState<OperationFilters>();
  const [page, setPage] = useState(1);
  const search = useDebounced(filters.q, 300);

  return {
    filters,
    change: (next: Partial<OperationFilters>) => {
      setFilters(next);
      setPage(1);
    },
    page,
    setPage,
    params: {
      page,
      page_size: PAGE_SIZE,
      search,
      status: filters.status,
      command: filters.command,
      days_back: filters.days,
    },
  };
}
