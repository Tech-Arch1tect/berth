import { createFileRoute } from '@tanstack/react-router';
import Notifications from '../../../features/admin/notifications/pages/Notifications';

export const Route = createFileRoute('/_app/admin/notifications')({
  component: Notifications,
});
