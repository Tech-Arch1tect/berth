import type { ComponentType } from 'react';
import {
  ArchiveBoxIcon,
  ArrowPathIcon,
  ArrowUpTrayIcon,
  BellAlertIcon,
  CalendarDaysIcon,
  CircleStackIcon,
  ClipboardDocumentListIcon,
  CloudArrowUpIcon,
  ComputerDesktopIcon,
  HomeIcon,
  KeyIcon,
  ServerIcon,
  ShieldCheckIcon,
  ShieldExclamationIcon,
  SignalIcon,
  UserCircleIcon,
  UsersIcon,
} from '@heroicons/react/24/outline';
import { theme } from '../theme';
import { cn } from '../utils/cn';

export interface NavItem {
  name: string;
  href: string;
  icon: ComponentType<{ className?: string }>;
  onPhoneBar?: boolean;
}

export interface NavBadge {
  count: number;
  live: boolean;
}

export const primaryNavigation: NavItem[] = [
  { name: 'Dashboard', href: '/', icon: HomeIcon, onPhoneBar: true },
  { name: 'Stacks', href: '/stacks', icon: CircleStackIcon, onPhoneBar: true },
  { name: 'Backups', href: '/backups', icon: ArchiveBoxIcon },
  { name: 'Schedules', href: '/schedules', icon: CalendarDaysIcon },
  {
    name: 'Activity',
    href: '/operation-logs',
    icon: ClipboardDocumentListIcon,
    onPhoneBar: true,
  },
];

export const accountNavigation: NavItem[] = [
  { name: 'Profile', href: '/profile', icon: UserCircleIcon },
  { name: 'Sessions', href: '/sessions', icon: ComputerDesktopIcon },
  { name: 'API Keys', href: '/api-keys', icon: KeyIcon },
];

export const adminNavigation: NavItem[] = [
  { name: 'Servers', href: '/admin/servers', icon: ServerIcon },
  { name: 'S3 Buckets', href: '/admin/s3-buckets', icon: CloudArrowUpIcon },
  { name: 'Monitoring', href: '/admin/monitoring', icon: SignalIcon },
  { name: 'Notifications', href: '/admin/notifications', icon: BellAlertIcon },
  { name: 'Users', href: '/admin/users', icon: UsersIcon },
  { name: 'Roles', href: '/admin/roles', icon: ShieldCheckIcon },
  { name: 'Migration', href: '/admin/migration', icon: ArrowUpTrayIcon },
  { name: 'Operation Logs', href: '/admin/operation-logs', icon: ClipboardDocumentListIcon },
  { name: 'Security Audit', href: '/admin/security-audit-logs', icon: ShieldExclamationIcon },
  { name: 'Agent Updates', href: '/admin/agent-update', icon: ArrowPathIcon },
];

export const isCurrent = ({ href }: NavItem, pathname: string) =>
  href === '/'
    ? pathname === '/'
    : pathname.startsWith(href) || (href === '/stacks' && pathname.startsWith('/servers'));

export const phoneBarItem = (active: boolean) =>
  cn(
    'flex min-h-[56px] flex-col items-center justify-center gap-0.5 pb-1 pt-1.5 text-[11px] font-medium',
    active ? theme.text.info : theme.text.subtle
  );
