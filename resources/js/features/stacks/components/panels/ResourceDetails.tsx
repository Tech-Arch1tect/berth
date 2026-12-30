import { CircleStackIcon, FolderIcon, GlobeAltIcon } from '@heroicons/react/24/outline';
import type { ComposeService, Network, Volume } from '../../../../api/generated/models';
import { cn } from '../../../../shared/utils/cn';
import { theme } from '../../../../shared/theme';
import { isMount, volumeLabel } from '../../utils/volumes';
import { Card, DetailPage, KeyValueCard, Rows, Tag } from '../../../../shared/components/Details';

const dateOf = (value?: string) => value && new Date(value).toLocaleString();

const existence = ({ exists, external }: { exists: boolean; external?: boolean }) => (
  <>
    {exists ? <Tag tone="success">Active</Tag> : <Tag>Not Created</Tag>}
    {external && <Tag tone="info">External</Tag>}
  </>
);

const ServiceLink = ({ name, onSelect }: { name: string; onSelect: (name: string) => void }) => (
  <button
    type="button"
    onClick={() => onSelect(name)}
    className={cn('text-sm font-medium hover:underline', theme.text.info)}
  >
    {name}
  </button>
);

interface NetworkDetailsProps {
  network: Network;
  services: ComposeService[];
  onSelectService: (service: string) => void;
}

export function NetworkDetails({ network, services, onSelectService }: NetworkDetailsProps) {
  const serviceOf = (container: string) =>
    services.find(({ containers }) => containers?.some(({ name }) => name === container))?.name;
  const address = network.ipam?.config?.[0];
  const containers = Object.entries(network.containers ?? {});
  return (
    <DetailPage icon={GlobeAltIcon} title={network.name} subtitle={existence(network)}>
      {network.exists && (
        <Card title="Configuration">
          <Rows
            values={{
              Driver: network.driver,
              Subnet: address?.subnet,
              Gateway: address?.gateway,
              Created: dateOf(network.created),
            }}
          />
        </Card>
      )}
      {containers.length > 0 && (
        <Card title={`Connected Containers (${containers.length})`}>
          <ul className="space-y-2">
            {containers.map(([id, { name, ipv4_address: ip }]) => {
              const service = serviceOf(name);
              return (
                <li key={id} className="flex flex-wrap items-center gap-x-3 text-sm">
                  {service && <ServiceLink name={service} onSelect={onSelectService} />}
                  <span className={cn('min-w-0 break-all', theme.text.muted)}>{name || id}</span>
                  <span className={cn('ml-auto font-mono text-xs', theme.text.standard)}>
                    {ip || 'no address'}
                  </span>
                </li>
              );
            })}
          </ul>
        </Card>
      )}
      <KeyValueCard title="Labels" values={network.labels} />
    </DetailPage>
  );
}

interface VolumeDetailsProps {
  volume: Volume;
  onSelectService: (service: string) => void;
}

export function VolumeDetails({ volume, onSelectService }: VolumeDetailsProps) {
  const mount = isMount(volume);
  const usedBy = volume.used_by ?? [];
  return (
    <DetailPage
      icon={mount ? FolderIcon : CircleStackIcon}
      title={volumeLabel(volume.name)}
      subtitle={mount ? <Tag>{`Mounted (${volume.driver})`}</Tag> : existence(volume)}
    >
      {volume.exists && !mount && (
        <Card title="Configuration">
          <Rows
            values={{
              Name: volume.name,
              Driver: volume.driver,
              Scope: volume.scope,
              Mountpoint: volume.mountpoint,
              Created: dateOf(volume.created),
            }}
          />
        </Card>
      )}
      <Card title={`Used By (${usedBy.length})`}>
        {usedBy.length === 0 && (
          <p className={cn('text-sm', theme.text.subtle)}>No container uses this.</p>
        )}
        <div className="space-y-3">
          {usedBy.map(({ container_name, service_name, mounts }, index) => (
            <div key={index}>
              <ServiceLink name={service_name} onSelect={onSelectService} />
              <span className={cn('ml-2 text-xs', theme.text.subtle)}>{container_name}</span>
              {mounts?.map(({ target, read_only }) => (
                <div key={target} className={cn('break-all font-mono text-xs', theme.text.muted)}>
                  {`${target} (${read_only ? 'read-only' : 'read and write'})`}
                </div>
              ))}
            </div>
          ))}
        </div>
      </Card>
      <KeyValueCard title="Driver Options" values={volume.driver_opts} />
      <KeyValueCard title="Labels" values={volume.labels} />
    </DetailPage>
  );
}
