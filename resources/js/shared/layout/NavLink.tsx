import { Link, useLocation } from '@tanstack/react-router';
import { ArrowPathIcon } from '@heroicons/react/24/outline';
import { theme } from '../theme';
import { cn } from '../utils/cn';
import { isCurrent, phoneBarItem, type NavBadge, type NavItem } from './navigation';

interface NavLinkProps {
  item: NavItem;
  place: 'list' | 'rail' | 'phoneBar';
  badge?: NavBadge;
  onClick?: () => void;
}

export function NavLink({ item, place, badge, onClick }: NavLinkProps) {
  const active = isCurrent(item, useLocation().pathname);
  const { name, href, icon: Icon } = item;
  const list = place === 'list';
  const { navigation } = theme;

  return (
    <Link
      to={href}
      onClick={onClick}
      title={place === 'rail' ? name : undefined}
      aria-label={place === 'rail' ? name : undefined}
      aria-current={active ? 'page' : undefined}
      className={
        place === 'phoneBar'
          ? phoneBarItem(active)
          : cn(
              navigation.itemBase,
              active ? navigation.itemActive : navigation.itemInactive,
              list ? 'gap-3' : 'justify-center px-0'
            )
      }
    >
      <span className="relative">
        <Icon
          className={
            place === 'phoneBar'
              ? 'h-6 w-6'
              : cn(navigation.iconBase, active ? navigation.iconActive : navigation.iconInactive)
          }
        />
        {badge && !list && (
          <span
            className={cn(
              'absolute -right-2.5 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[10px] font-semibold text-white',
              badge.live ? 'animate-pulse bg-teal-600' : 'bg-zinc-400 dark:bg-zinc-600'
            )}
          >
            {badge.count}
          </span>
        )}
      </span>
      {place !== 'rail' && name}
      {badge && list && (
        <span
          className={cn(
            theme.badges.tag.base,
            badge.live ? theme.badges.tag.info : theme.badges.tag.neutral,
            'ml-auto tabular-nums'
          )}
        >
          {badge.live && <ArrowPathIcon className="h-3 w-3 animate-spin" />}
          {badge.count}
        </span>
      )}
      {active && list && !badge && <span className={navigation.indicator} />}
    </Link>
  );
}
