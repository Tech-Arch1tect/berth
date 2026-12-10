import { createFileRoute } from '@tanstack/react-router';
import ScheduleRuns from '../../features/schedules/pages/ScheduleRuns';

export const Route = createFileRoute('/_app/schedules_/$jobid')({
  component: ScheduleRuns,
});
