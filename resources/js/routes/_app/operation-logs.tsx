import { createFileRoute } from '@tanstack/react-router';
import OperationLogs from '../../features/operation-logs/pages/OperationLogs';
import { parseOperationFilters } from '../../features/operation-logs/filters';

export const Route = createFileRoute('/_app/operation-logs')({
  validateSearch: parseOperationFilters,
  component: OperationLogs,
});
