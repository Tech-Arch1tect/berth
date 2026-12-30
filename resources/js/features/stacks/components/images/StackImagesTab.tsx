import { ArrowPathIcon, Square2StackIcon } from '@heroicons/react/24/outline';
import type { ImageUpdate } from '../../../../api/generated/models';
import { Button } from '../../../../shared/components/Button';
import { EmptyState } from '../../../../shared/components/EmptyState';
import { LoadError } from '../../../../shared/components/LoadError';
import { LoadingSpinner } from '../../../../shared/components/LoadingSpinner';
import { useServerStack } from '../../../../shared/contexts/ServerStackContext';
import { theme } from '../../../../shared/theme';
import { cn } from '../../../../shared/utils/cn';
import { updateForContainer } from '../../../image-updates/updateMatching';
import { useStackImages } from '../../hooks/stackQueries';
import { ContainerImageCard } from './ContainerImageCard';

const count = (amount: number, noun: string) => `${amount} ${noun}${amount === 1 ? '' : 's'}`;

export function StackImagesTab({ imageUpdates }: { imageUpdates?: ImageUpdate[] }) {
  const { serverId, stackName } = useServerStack();
  const query = useStackImages(serverId, stackName);
  const images = query.data ?? [];

  if (query.isLoading) return <LoadingSpinner size="lg" text="Inspecting container images..." />;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h2 className={cn('text-xl font-bold', theme.text.strong)}>Images</h2>
          {query.data && (
            <p className={cn('text-sm', theme.text.subtle)}>
              {`${count(images.length, 'container')} using ${count(new Set(images.map((image) => image.image_name)).size, 'unique image')}`}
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
      {query.data?.length === 0 && (
        <EmptyState
          icon={Square2StackIcon}
          title="No images found"
          description="This stack doesn't have any containers with image information."
        />
      )}
      {images.map((image) => (
        <ContainerImageCard
          key={`${image.container_name}-${image.image_id}`}
          imageDetails={image}
          update={updateForContainer(imageUpdates, image.container_name, stackName)}
        />
      ))}
    </div>
  );
}
