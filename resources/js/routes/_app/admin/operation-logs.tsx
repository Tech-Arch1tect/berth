import { createFileRoute } from '@tanstack/react-router';
import OperationLogs from '../../../features/admin/operation-logs/pages/OperationLogs';
import { parseOperationFilters } from '../../../features/operation-logs/filters';

export const Route = createFileRoute('/_app/admin/operation-logs')({
  validateSearch: parseOperationFilters,
  component: OperationLogs,
});
