import { createFileRoute } from '@tanstack/react-router';
import Monitoring from '../../../features/admin/monitoring/pages/Monitoring';

export const Route = createFileRoute('/_app/admin/monitoring')({
  component: Monitoring,
});
