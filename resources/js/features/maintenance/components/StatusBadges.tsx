import { cn } from '../../../shared/utils/cn';
import { theme } from '../../../shared/theme';

type Tone = 'success' | 'danger' | 'info' | 'warning' | 'neutral';

const CONTAINER_STATES: Record<string, Tone> = {
  running: 'success',
  exited: 'danger',
  created: 'info',
  paused: 'warning',
  restarting: 'info',
  removing: 'warning',
  dead: 'neutral',
};

function Badge({ tone, label }: { tone: Tone; label: string }) {
  return <span className={cn(theme.badges.tag.base, theme.badges.tag[tone])}>{label}</span>;
}

export function ContainerStatusBadge({ status }: { status: string }) {
  const tone = CONTAINER_STATES[status.toLowerCase()];
  if (!tone) return <Badge tone="neutral" label={status} />;
  return <Badge tone={tone} label={status.charAt(0).toUpperCase() + status.slice(1)} />;
}

export function ResourceStatusBadge({
  unused,
  dangling = false,
}: {
  unused?: boolean;
  dangling?: boolean;
}) {
  if (dangling) return <Badge tone="warning" label="Dangling" />;
  if (unused) return <Badge tone="danger" label="Unused" />;
  return <Badge tone="success" label="Active" />;
}
