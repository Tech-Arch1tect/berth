import { useLocation, useNavigate } from '@tanstack/react-router';
import { CircleStackIcon, KeyIcon, WrenchScrewdriverIcon } from '@heroicons/react/24/outline';
import { useMaintenancePermissions } from '../../features/maintenance/hooks/useMaintenancePermissions';
import { useRegistryPermissions } from '../../features/registries/hooks/useRegistryPermissions';
import { SectionTabs } from '../components/SectionTabs';

export function ServerNavigation({ serverId }: { serverId: number }) {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const { data: maintenance } = useMaintenancePermissions({ serverid: serverId });
  const { data: registries } = useRegistryPermissions({ serverId });
  const hrefOf = (page: string) => `/servers/${serverId}/${page}`;

  return (
    <SectionTabs
      aria-label="Server pages"
      className="shrink-0"
      tabs={[
        { id: 'stacks', label: 'Stacks', icon: CircleStackIcon },
        {
          id: 'registries',
          label: 'Registries',
          icon: KeyIcon,
          hidden: registries?.canManage !== true,
        },
        {
          id: 'maintenance',
          label: 'Maintenance',
          icon: WrenchScrewdriverIcon,
          hidden: maintenance?.maintenance?.read !== true,
        },
      ]}
      activeTab={pathname.split('/')[3]}
      getTabHref={hrefOf}
      onTabChange={(page) => void navigate({ to: hrefOf(page) })}
    />
  );
}
