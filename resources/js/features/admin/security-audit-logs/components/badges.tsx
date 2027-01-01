import { CheckCircleIcon, XCircleIcon } from '@heroicons/react/24/outline';
import { Tag, type Tone } from '../../../../shared/components/Details';
import { categoryLabel } from '../categories';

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

export function SeverityBadge({ severity }: { severity: string }) {
  return <Tag tone={SEVERITY_TONES[severity]}>{severity}</Tag>;
}

export function CategoryBadge({ category }: { category: string }) {
  return <Tag tone={CATEGORY_TONES[category]}>{categoryLabel(category)}</Tag>;
}

export function OutcomeBadge({ success }: { success: boolean }) {
  return (
    <Tag tone={success ? 'success' : 'danger'} icon={success ? CheckCircleIcon : XCircleIcon}>
      {success ? 'Success' : 'Failed'}
    </Tag>
  );
}
