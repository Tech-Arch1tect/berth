import { useMemo, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { useBlocker } from '@tanstack/react-router';
import { Banner } from '../../../shared/components/Banner';
import { Button } from '../../../shared/components/Button';
import { ConfirmationModal } from '../../../shared/components/ConfirmationModal';
import { EmptyState } from '../../../shared/components/EmptyState';
import { LoadingSpinner } from '../../../shared/components/LoadingSpinner';
import { Modal } from '../../../shared/components/Modal';
import { SectionTabs } from '../../../shared/components/SectionTabs';
import { cn } from '../../../shared/utils/cn';
import { theme } from '../../../shared/theme';
import { patchApiV1ServersServeridStacksStacknameCompose } from '../../../api/generated/compose/compose';
import { messageFromApiError } from '../../../shared/utils/api-errors';
import { useComposeConfig } from '../hooks/useComposeConfig';
import type { ResourceKind } from '../types';
import { normaliseComposeConfig } from '../utils/composeNormaliser';
import { ComposeEditorProvider, useComposeEditor } from './ComposeEditorProvider';
import { ServicesTab } from './ServicesTab';
import { ResourceTab } from './sections/ResourceTab';
import { DiffPreviewView } from './views/DiffPreviewView';

interface EditorProps {
  onClose: () => void;
  serverId: number;
  stackName: string;
  composeFile: string;
  canManageSecrets: boolean;
}

export function ComposeEditorModal({ isOpen, ...props }: EditorProps & { isOpen: boolean }) {
  return isOpen ? <ComposeEditor {...props} /> : null;
}

function ComposeEditor(props: EditorProps) {
  const query = useComposeConfig(props);
  const config = useMemo(() => normaliseComposeConfig(query.data), [query.data]);
  return (
    <ComposeEditorProvider config={config}>
      <EditorWindow {...props} query={query} />
    </ComposeEditorProvider>
  );
}

const TABS = [
  { id: 'services', label: 'Services' },
  { id: 'networks', label: 'Networks' },
  { id: 'volumes', label: 'Volumes' },
  { id: 'secrets', label: 'Secrets' },
  { id: 'configs', label: 'Configs' },
  { id: 'preview', label: 'Preview' },
];

type Tab = 'services' | ResourceKind | 'preview';

function EditorWindow({
  onClose,
  serverId,
  stackName,
  composeFile,
  canManageSecrets,
  query,
}: EditorProps & { query: ReturnType<typeof useComposeConfig> }) {
  const { isDirty, apiChanges, resetChanges } = useComposeEditor();
  const [tab, setTab] = useState<Tab>('services');
  const [selectedService, setSelectedService] = useState<string | null>(null);
  const [previewed, setPreviewed] = useState<typeof apiChanges | null>(null);
  const [closing, setClosing] = useState(false);

  const save = useMutation({
    mutationFn: async () => {
      await patchApiV1ServersServeridStacksStacknameCompose(serverId, stackName, {
        changes: apiChanges,
      });
      await query.refetch();
    },
    onSuccess: resetChanges,
  });
  const saving = save.isPending;

  const blocker = useBlocker({
    shouldBlockFn: () => isDirty,
    enableBeforeUnload: () => isDirty,
    withResolver: true,
  });
  const leaving = blocker.status === 'blocked';

  const showTab = (next: Tab) => {
    setTab(next);
    if (next === 'preview') setPreviewed(apiChanges);
  };

  return (
    <Modal
      isOpen
      onClose={() => (isDirty ? setClosing(true) : onClose())}
      title="Compose Editor"
      subtitle={composeFile}
      size="2xl"
      closeOnOverlayClick={false}
      showCloseButton={!saving}
      childrenHandleScroll
      fullScreenOnMobile
    >
      {query.data ? (
        <div className="flex min-h-0 flex-1 flex-col">
          <div className="mb-4 flex shrink-0 flex-wrap items-center gap-x-4 gap-y-2">
            <SectionTabs
              tabs={TABS}
              activeTab={tab}
              onTabChange={(id) => showTab(id as Tab)}
              aria-label="Compose sections"
              className="w-full min-w-0 lg:w-auto lg:flex-1"
            />
            <div className="ml-auto flex items-center gap-2">
              {isDirty && (
                <>
                  <span className={cn('text-xs', theme.text.muted)}>Unsaved changes</span>
                  <Button
                    onClick={() => {
                      resetChanges();
                      save.reset();
                    }}
                    disabled={saving}
                  >
                    Discard All
                  </Button>
                </>
              )}
              {isDirty && previewed !== apiChanges ? (
                <Button tone="primary" onClick={() => showTab('preview')}>
                  Preview Changes
                </Button>
              ) : (
                <Button
                  tone="primary"
                  onClick={() => save.mutate()}
                  disabled={!isDirty}
                  pending={saving}
                >
                  Save All Changes
                </Button>
              )}
            </div>
          </div>

          {save.error && (
            <Banner tone="danger" className="mb-4 shrink-0">
              {messageFromApiError(save.error, 'The changes could not be saved')}
            </Banner>
          )}

          {tab === 'services' ? (
            <ServicesTab
              serverId={serverId}
              stackName={stackName}
              canManageSecrets={canManageSecrets}
              disabled={saving}
              selected={selectedService}
              onSelect={setSelectedService}
            />
          ) : (
            <div className="min-h-0 flex-1 overflow-y-auto">
              {tab === 'preview' ? (
                <DiffPreviewView
                  serverId={serverId}
                  stackName={stackName}
                  changes={apiChanges}
                  hasChanges={isDirty}
                />
              ) : (
                <fieldset disabled={saving} className="min-w-0">
                  <ResourceTab key={tab} kind={tab} />
                </fieldset>
              )}
            </div>
          )}
        </div>
      ) : query.error ? (
        <EmptyState
          variant="error"
          title="Could not load the compose file"
          description={messageFromApiError(query.error, 'The server did not answer.')}
          action={{ label: 'Try again', onClick: () => query.refetch() }}
        />
      ) : (
        <div className="flex justify-center py-12">
          <LoadingSpinner size="lg" />
        </div>
      )}

      <ConfirmationModal
        isOpen={closing || leaving}
        onClose={() => {
          setClosing(false);
          blocker.reset?.();
        }}
        onConfirm={() => (leaving ? blocker.proceed?.() : onClose())}
        title="Unsaved changes"
        message="Close the editor and discard your changes to the compose file?"
        confirmText="Discard changes"
        cancelText="Keep editing"
      />
    </Modal>
  );
}
