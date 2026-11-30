import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { cn } from '../../../shared/utils/cn';
import { theme } from '../../../shared/theme';
import { Modal } from '../../../shared/components/Modal';
import {
  usePostApiV1ApiKeys,
  usePutApiV1ApiKeysIdScopes,
  useGetApiV1ApiKeysGrantablePermissions,
  getGetApiV1ApiKeysIdScopesQueryKey,
} from '../../../api/generated/api-keys/api-keys';
import { fieldErrorsFromApiError, messageFromApiError } from '../../../shared/utils/api-errors';
import { stackPatternError } from '../../../shared/utils/permissionScopes';
import type { ScopeEntry } from '../../../shared/utils/permissionScopes';
import {
  EMPTY_PRESET_STATE,
  addScopeRequestFromEntry,
  apiKeyDenialReason,
  presetScopeEntries,
} from '../scopeGrants';
import type { PresetState } from '../scopeGrants';
import { ApiKeyPresetSection } from './ApiKeyPresetSection';
import { NewKeyResultModal } from './NewKeyResultModal';
import type { CreatedApiKey, ScopeResult } from './NewKeyResultModal';

interface NewAPIKeyForm {
  name: string;
  expires_at: string;
}

const EMPTY_FORM: NewAPIKeyForm = { name: '', expires_at: '' };

interface CreateApiKeyModalProps {
  isOpen: boolean;
  onClose: () => void;
  onCreated?: (key: CreatedApiKey) => void;
  onError?: (message: string) => void;
}

export function CreateApiKeyModal({ isOpen, onClose, onCreated, onError }: CreateApiKeyModalProps) {
  const queryClient = useQueryClient();
  const [formData, setFormData] = useState<NewAPIKeyForm>(EMPTY_FORM);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [presetState, setPresetState] = useState<PresetState>(EMPTY_PRESET_STATE);
  const [presetError, setPresetError] = useState<string | null>(null);
  const [newKeyData, setNewKeyData] = useState<CreatedApiKey | null>(null);
  const [scopeResult, setScopeResult] = useState<ScopeResult | null>(null);

  const setData = <K extends keyof NewAPIKeyForm>(field: K, value: NewAPIKeyForm[K]) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
  };

  const reset = () => {
    setFormData(EMPTY_FORM);
    setErrors({});
    setPresetState(EMPTY_PRESET_STATE);
    setPresetError(null);
  };

  const { data: grantableResponse } = useGetApiV1ApiKeysGrantablePermissions({
    query: { enabled: isOpen && presetState.presetId !== '' },
  });
  const grantable = grantableResponse?.data;
  const { entries, skipped } = grantable
    ? presetScopeEntries(presetState, apiKeyDenialReason(grantable))
    : { entries: [], skipped: [] };

  const replaceScopes = usePutApiV1ApiKeysIdScopes();

  const applyScopes = async (keyId: number, desired: ScopeEntry[]) => {
    setScopeResult({ status: 'applying' });
    try {
      const response = await replaceScopes.mutateAsync({
        id: keyId,
        data: { scopes: desired.map(addScopeRequestFromEntry) },
      });
      setScopeResult({ status: 'applied', count: response.data.length });
    } catch (error) {
      setScopeResult({
        status: 'failed',
        message: messageFromApiError(error, 'The permissions could not be applied'),
      });
    } finally {
      queryClient.invalidateQueries({ queryKey: getGetApiV1ApiKeysIdScopesQueryKey(keyId) });
    }
  };

  const createMutation = usePostApiV1ApiKeys();

  const validatePreset = (): string | null => {
    if (presetState.presetId === '') return null;
    if (!grantable) return 'Your grantable permissions are still loading';
    if (
      presetState.stackPatterns.some((pattern) => pattern.length > 0 && stackPatternError(pattern))
    ) {
      return 'Fix the highlighted stack patterns';
    }
    if (!presetState.stackPatterns.some((pattern) => pattern.length > 0)) {
      return 'Add at least one stack pattern';
    }
    if (!presetState.allServers && presetState.serverIds.length === 0) {
      return 'Select at least one server';
    }
    if (entries.length === 0) {
      return 'Your account cannot grant any of these permissions on the chosen servers';
    }
    return null;
  };

  const createAPIKey = (e: React.FormEvent) => {
    e.preventDefault();

    const presetErrorValue = validatePreset();
    setPresetError(presetErrorValue);
    if (presetErrorValue) return;

    const payload: { name: string; expires_at?: string } = { name: formData.name };
    if (formData.expires_at) {
      payload.expires_at = new Date(formData.expires_at).toISOString();
    }
    const desired = entries;

    createMutation.mutate(
      { data: payload },
      {
        onSuccess: (response) => {
          const created: CreatedApiKey = {
            id: response.data.api_key.id,
            key: response.data.plain_key,
            name: response.data.api_key.name,
          };
          setNewKeyData(created);
          onClose();
          reset();
          onCreated?.(created);
          if (desired.length > 0) {
            void applyScopes(created.id, desired);
          }
        },
        onError: (error: unknown) => {
          setErrors(fieldErrorsFromApiError(error));
          onError?.(messageFromApiError(error, 'Failed to create API key'));
        },
      }
    );
  };

  const closeResult = () => {
    setNewKeyData(null);
    setScopeResult(null);
  };

  return (
    <>
      <NewKeyResultModal
        isOpen={!!newKeyData}
        onClose={closeResult}
        newKeyData={newKeyData}
        scopeResult={scopeResult}
      />
      <Modal
        isOpen={isOpen}
        onClose={() => {
          onClose();
          reset();
        }}
        title="Create New API Key"
        size="md"
        footer={
          <div className="flex justify-end space-x-3 w-full">
            <button
              type="button"
              onClick={() => {
                onClose();
                reset();
              }}
              className={theme.buttons.secondary}
            >
              Cancel
            </button>
            <button
              type="submit"
              form="create-api-key-form"
              disabled={createMutation.isPending}
              className={cn(theme.buttons.primary, 'disabled:opacity-50')}
            >
              {createMutation.isPending ? 'Creating...' : 'Create'}
            </button>
          </div>
        }
      >
        <form id="create-api-key-form" onSubmit={createAPIKey}>
          <div className="mb-4">
            <label htmlFor="api-key-name" className={cn(theme.forms.label, 'mb-2')}>
              Name
            </label>
            <input
              id="api-key-name"
              type="text"
              value={formData.name}
              onChange={(e) => setData('name', e.target.value)}
              className={cn('w-full', theme.forms.input)}
              placeholder="My API Key"
              required
            />
            {errors.name && <p className={cn('mt-1 text-sm', theme.text.danger)}>{errors.name}</p>}
          </div>
          <div className="mb-4">
            <label htmlFor="api-key-expires-at" className={cn(theme.forms.label, 'mb-2')}>
              Expires At (Optional)
            </label>
            <input
              id="api-key-expires-at"
              type="datetime-local"
              value={formData.expires_at}
              onChange={(e) => setData('expires_at', e.target.value)}
              className={cn('w-full', theme.forms.input)}
            />
            {errors.expires_at && (
              <p className={cn('mt-1 text-sm', theme.text.danger)}>{errors.expires_at}</p>
            )}
          </div>
          <ApiKeyPresetSection
            state={presetState}
            servers={grantable?.servers ?? []}
            skipped={skipped}
            onChange={setPresetState}
          />
          {presetError && <p className={cn('mb-4 text-sm', theme.text.danger)}>{presetError}</p>}
        </form>
      </Modal>
    </>
  );
}
