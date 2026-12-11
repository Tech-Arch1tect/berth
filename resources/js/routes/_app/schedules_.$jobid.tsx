import { createFileRoute } from '@tanstack/react-router';
import ScheduleRuns from '../../features/schedules/pages/ScheduleRuns';

export const Route = createFileRoute('/_app/schedules_/$jobid')({
  validateSearch: (search: Record<string, unknown>): { run?: number } => {
    const run = Number(search.run);
    return Number.isInteger(run) && run > 0 ? { run } : {};
  },
  component: ScheduleRuns,
});
