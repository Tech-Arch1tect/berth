import { CircleStackIcon, FolderIcon, GlobeAltIcon } from '@heroicons/react/24/outline';
import type { Network, Volume } from '../../../../api/generated/models';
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

export function NetworkDetails({ network }: { network: Network }) {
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
          <Rows
            values={Object.fromEntries(
              containers.map(([id, endpoint]) => [
                endpoint.name || id,
                endpoint.ipv4_address || 'no address',
              ])
            )}
          />
        </Card>
      )}
      <KeyValueCard title="Labels" values={network.labels} />
    </DetailPage>
  );
}

export function VolumeDetails({ volume }: { volume: Volume }) {
  const mount = isMount(volume);
  const usedBy = volume.used_by ?? [];
  return (
    <DetailPage
      icon={mount ? FolderIcon : CircleStackIcon}
      title={volumeLabel(volume)}
      subtitle={mount ? <Tag>{`Mounted (${volume.driver})`}</Tag> : existence(volume)}
    >
      {volume.exists && !mount && (
        <Card title="Configuration">
          <Rows
            values={{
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
              <span className={cn('text-sm font-medium', theme.text.strong)}>{container_name}</span>
              <span className={cn('ml-2 text-xs', theme.text.subtle)}>({service_name})</span>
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
