import { createFileRoute } from '@tanstack/react-router';
import Schedules from '../../features/schedules/pages/Schedules';

export const Route = createFileRoute('/_app/schedules')({
  component: Schedules,
});
