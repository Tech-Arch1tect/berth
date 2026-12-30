import { ArrowPathIcon, Square2StackIcon } from '@heroicons/react/24/outline';
import type { ComposeService, ContainerImageDetails } from '../../../../api/generated/models';
import { Button } from '../../../../shared/components/Button';
import { EmptyState } from '../../../../shared/components/EmptyState';
import { LoadError } from '../../../../shared/components/LoadError';
import { LoadingSpinner } from '../../../../shared/components/LoadingSpinner';
import { useServerStack } from '../../../../shared/contexts/ServerStackContext';
import { theme } from '../../../../shared/theme';
import { cn } from '../../../../shared/utils/cn';
import { imageStateOf, knownState, type ImageChecks } from '../../../image-updates/imageState';
import { useStackImages, type Loadable } from '../../hooks/stackQueries';
import { ImageCard, type UsedImage } from './ImageCard';

const count = (amount: number, noun: string) => `${amount} ${noun}${amount === 1 ? '' : 's'}`;

interface StackImagesTabProps {
  services: ComposeService[];
  checks: Loadable<ImageChecks>;
  onSelectService: (service: string) => void;
}

export function StackImagesTab({ services, checks, onSelectService }: StackImagesTabProps) {
  const { serverId, stackName } = useServerStack();
  const query = useStackImages(serverId, stackName);
  const containers = query.data ?? [];

  if (query.isLoading) return <LoadingSpinner size="lg" text="Inspecting container images..." />;

  const describe = ({ container_name: name, image_name: image }: ContainerImageDetails) => {
    const service = services.find((item) => item.containers?.some((one) => one.name === name));
    const state = service?.containers?.find((one) => one.name === name)?.state ?? '';
    return {
      service: service?.name,
      state: checks.data && imageStateOf(checks.data, service?.name ?? '', { name, image, state }),
    };
  };

  const images = new Map<string, UsedImage>();
  for (const details of containers) {
    const key = `${details.image_id} ${details.image_name}`;
    const known = images.get(key);
    const { service, state } = describe(details);
    const usedBy = [...(known?.usedBy ?? []), ...(service ? [service] : [])];
    images.set(key, {
      details,
      usedBy: [...new Set(usedBy)].sort(),
      state: knownState(known?.state, state),
    });
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h2 className={cn('text-xl font-bold', theme.text.strong)}>Images</h2>
          {query.data && (
            <p className={cn('text-sm', theme.text.subtle)}>
              {`${count(images.size, 'image')} in ${count(containers.length, 'container')}`}
            </p>
          )}
        </div>
        <Button
          icon={ArrowPathIcon}
          onClick={() => void query.refetch()}
          pending={query.isFetching}
          pendingLabel="Refreshing..."
        >
          Refresh
        </Button>
      </div>
      <LoadError what="image details" query={query} />
      <LoadError what="image updates" query={checks} />
      {query.data?.length === 0 && (
        <EmptyState
          icon={Square2StackIcon}
          title="No images found"
          description="This stack doesn't have any containers with image information."
        />
      )}
      {[...images].map(([key, image]) => (
        <ImageCard key={key} image={image} onSelectService={onSelectService} />
      ))}
    </div>
  );
}
