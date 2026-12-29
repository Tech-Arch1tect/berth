import { CheckCircleIcon, XCircleIcon } from '@heroicons/react/24/outline';
import { cn } from '../../../../shared/utils/cn';
import { theme } from '../../../../shared/theme';
import { categoryLabel } from '../categories';

type Tone = 'neutral' | 'info' | 'success' | 'danger' | 'warning';

const SEVERITY_TONES: Record<string, Tone> = {
  critical: 'danger',
  high: 'warning',
  medium: 'warning',
  low: 'info',
};

const CATEGORY_TONES: Record<string, Tone> = {
  auth: 'info',
  user_mgmt: 'info',
  rbac: 'warning',
  server: 'success',
  file: 'warning',
};

const tag = (tone: Tone = 'neutral') => cn(theme.badges.tag.base, theme.badges.tag[tone]);

export function SeverityBadge({ severity }: { severity: string }) {
  return <span className={tag(SEVERITY_TONES[severity])}>{severity}</span>;
}

export function CategoryBadge({ category }: { category: string }) {
  return <span className={tag(CATEGORY_TONES[category])}>{categoryLabel(category)}</span>;
}

export function OutcomeBadge({ success }: { success: boolean }) {
  const Icon = success ? CheckCircleIcon : XCircleIcon;
  return (
    <span className={tag(success ? 'success' : 'danger')}>
      <Icon className="h-3 w-3" />
      {success ? 'Success' : 'Failed'}
    </span>
  );
}
