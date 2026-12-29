import { useNavigate } from '@tanstack/react-router';
import { ShieldCheckIcon } from '@heroicons/react/24/outline';
import { cn } from '../../../shared/utils/cn';
import { theme } from '../../../shared/theme';
import { Banner } from '../../../shared/components/Banner';
import { Button } from '../../../shared/components/Button';
import { CopyButton } from '../../../shared/components/CopyButton';
import { Modal } from '../../../shared/components/Modal';

export interface CreatedApiKey {
  id: number;
  key: string;
  name: string;
}

export type ScopeResult =
  | { status: 'applying' }
  | { status: 'applied'; count: number }
  | { status: 'failed'; message: string };

interface NewKeyResultModalProps {
  onClose: () => void;
  newKey: CreatedApiKey | null;
  scopeResult: ScopeResult | null;
}

export function NewKeyResultModal({ onClose, newKey, scopeResult }: NewKeyResultModalProps) {
  const navigate = useNavigate();
  if (!newKey) return null;

  return (
    <Modal
      isOpen
      onClose={onClose}
      title="API Key Created"
      subtitle={newKey.name}
      size="lg"
      closeOnOverlayClick={false}
      footer={
        <Button tone="primary" onClick={onClose}>
          Done
        </Button>
      }
    >
      <div className="space-y-4">
        <Banner tone="warning">Copy this API key now. It will not be shown again.</Banner>
        <div>
          <label htmlFor="new-api-key" className={theme.forms.label}>
            API Key
          </label>
          <div className="mt-1 flex items-center space-x-2">
            <input
              id="new-api-key"
              type="text"
              value={newKey.key}
              readOnly
              className={cn(theme.forms.input, theme.surface.code, 'flex-1 font-mono text-sm')}
            />
            <CopyButton text={newKey.key} label="Copy API key to clipboard" />
          </div>
        </div>
        {scopeResult?.status === 'applying' && (
          <p className={cn('text-sm', theme.text.muted)}>Applying permissions...</p>
        )}
        {scopeResult?.status === 'applied' && (
          <p className={cn('text-sm', theme.text.success)}>
            Permissions applied: the key has {scopeResult.count}{' '}
            {scopeResult.count === 1 ? 'scope' : 'scopes'}.
          </p>
        )}
        {scopeResult?.status === 'failed' && (
          <Banner tone="danger">
            <p className="mb-3">
              The API key was created without permissions: {scopeResult.message}. Add them from its
              Scopes page.
            </p>
            <Button
              icon={ShieldCheckIcon}
              onClick={() =>
                navigate({ to: '/api-keys/$keyid/scopes', params: { keyid: String(newKey.id) } })
              }
            >
              Manage Scopes
            </Button>
          </Banner>
        )}
      </div>
    </Modal>
  );
}
