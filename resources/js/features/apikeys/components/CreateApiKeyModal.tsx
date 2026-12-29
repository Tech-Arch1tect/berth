import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { cn } from '../../../shared/utils/cn';
import { theme } from '../../../shared/theme';
import { FormModal } from '../../../shared/components/FormModal';
import { TextField } from '../../../shared/components/TextField';
import {
  postApiV1ApiKeys,
  putApiV1ApiKeysIdScopes,
  useGetApiV1ApiKeysGrantablePermissions,
  getGetApiV1ApiKeysIdScopesQueryKey,
  getGetApiV1ApiKeysQueryKey,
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
import { ApiKeyPresetSection } from './ApiKeyPresetSection';
import { NewKeyResultModal } from './NewKeyResultModal';
import type { CreatedApiKey, ScopeResult } from './NewKeyResultModal';

interface CreateApiKeyModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export function CreateApiKeyModal({ isOpen, onClose }: CreateApiKeyModalProps) {
  const queryClient = useQueryClient();
  const [name, setName] = useState('');
  const [expiresAt, setExpiresAt] = useState('');
  const [presetState, setPresetState] = useState(EMPTY_PRESET_STATE);
  const [presetError, setPresetError] = useState<string | null>(null);
  const [newKey, setNewKey] = useState<CreatedApiKey | null>(null);
  const [scopeResult, setScopeResult] = useState<ScopeResult | null>(null);

  const { data: grantableResponse } = useGetApiV1ApiKeysGrantablePermissions({
    query: { enabled: isOpen && presetState.presetId !== '' },
  });
  const grantable = grantableResponse?.data;
  const { entries, skipped } = grantable
    ? presetScopeEntries(presetState, apiKeyDenialReason(grantable))
    : { entries: [], skipped: [] };

  const refreshList = () =>
    queryClient.invalidateQueries({ queryKey: getGetApiV1ApiKeysQueryKey(), exact: true });

  const applyScopes = async (keyId: number, desired: ScopeEntry[]) => {
    setScopeResult({ status: 'applying' });
    try {
      const response = await putApiV1ApiKeysIdScopes(keyId, {
        scopes: desired.map(addScopeRequestFromEntry),
      });
      setScopeResult({ status: 'applied', count: response.data.length });
    } catch (error) {
      setScopeResult({
        status: 'failed',
        message: messageFromApiError(error, 'The permissions could not be applied'),
      });
    } finally {
      void queryClient.invalidateQueries({ queryKey: getGetApiV1ApiKeysIdScopesQueryKey(keyId) });
      void refreshList();
    }
  };

  const creation = useMutation({
    mutationFn: (_desired: ScopeEntry[]) =>
      postApiV1ApiKeys({
        name,
        ...(expiresAt && { expires_at: new Date(expiresAt).toISOString() }),
      }),
    onSuccess: (response, desired) => {
      const { api_key, plain_key } = response.data;
      close();
      setNewKey({ id: api_key.id, key: plain_key, name: api_key.name });
      if (desired.length > 0) void applyScopes(api_key.id, desired);
      else void refreshList();
    },
  });

  const close = () => {
    onClose();
    creation.reset();
    setName('');
    setExpiresAt('');
    setPresetState(EMPTY_PRESET_STATE);
    setPresetError(null);
  };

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

  const submit = () => {
    const invalid = validatePreset();
    setPresetError(invalid);
    if (!invalid) creation.mutate(entries);
  };

  const errors = fieldErrorsFromApiError(creation.error);

  return (
    <>
      <NewKeyResultModal
        onClose={() => {
          setNewKey(null);
          setScopeResult(null);
        }}
        newKey={newKey}
        scopeResult={scopeResult}
      />
      <FormModal
        isOpen={isOpen}
        onClose={close}
        onSubmit={submit}
        pending={creation.isPending}
        error={
          creation.error
            ? messageFromApiError(creation.error, 'Failed to create the API key')
            : null
        }
        title="Create API Key"
        submitLabel="Create"
        pendingLabel="Creating..."
      >
        <TextField label="Name" required value={name} onChange={setName} error={errors.name} />
        <TextField
          label="Expires At (Optional)"
          type="datetime-local"
          value={expiresAt}
          onChange={setExpiresAt}
          error={errors.expires_at}
        />
        <ApiKeyPresetSection
          state={presetState}
          servers={grantable?.servers ?? []}
          skipped={skipped}
          onChange={setPresetState}
        />
        {presetError && <p className={cn('text-sm', theme.text.danger)}>{presetError}</p>}
      </FormModal>
    </>
  );
}
