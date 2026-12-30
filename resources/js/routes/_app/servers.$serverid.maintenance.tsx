import { createFileRoute } from '@tanstack/react-router';
import { parseMaintenanceSearch } from '../../features/maintenance/maintenanceSearch';
import Maintenance from '../../features/maintenance/pages/Maintenance';

export const Route = createFileRoute('/_app/servers/$serverid/maintenance')({
  validateSearch: parseMaintenanceSearch,
  component: Maintenance,
});
