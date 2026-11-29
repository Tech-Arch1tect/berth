import type { ReactNode } from 'react';
import { describe, expect, it } from 'vitest';
import { act, renderHook } from '@testing-library/react';

import { ComposeEditorProvider, useComposeEditor } from './ComposeEditorProvider';
import type { RawComposeConfig } from '../types';

const compose = {
  services: {
    web: { image: 'nginx:1' },
    db: { image: 'postgres:16' },
  },
} as unknown as RawComposeConfig;

function renderEditor() {
  const wrapper = ({ children }: { children: ReactNode }) => (
    <ComposeEditorProvider>{children}</ComposeEditorProvider>
  );
  const { result } = renderHook(() => useComposeEditor(), { wrapper });
  act(() => result.current.setComposeData(compose));
  return result;
}

describe('renaming a service in the compose editor', () => {
  it('keeps the renamed service editable under its new name', () => {
    const editor = renderEditor();
    act(() => editor.current.renameService('web', 'site'));

    expect(editor.current.getServiceConfig('site')?.image).toBe('nginx:1');

    act(() => editor.current.updateService('site', { image: 'nginx:2' }));

    expect(editor.current.state.pendingChanges.serviceChanges).toEqual({
      web: { image: 'nginx:2' },
    });
    expect(editor.current.getServiceConfig('site')?.image).toBe('nginx:2');
  });

  it('records a chain of renames against the original name', () => {
    const editor = renderEditor();
    act(() => editor.current.renameService('web', 'site'));
    act(() => editor.current.renameService('site', 'app'));

    expect(editor.current.state.pendingChanges.renameServices).toEqual({ web: 'app' });

    act(() => editor.current.renameService('app', 'web'));

    expect(editor.current.state.pendingChanges.renameServices).toEqual({});
  });

  it('deletes a renamed service by its original name', () => {
    const editor = renderEditor();
    act(() => editor.current.renameService('db', 'database'));
    act(() => editor.current.deleteService('database'));

    expect(editor.current.state.pendingChanges.deleteServices).toEqual(['db']);
    expect(editor.current.state.pendingChanges.renameServices).toEqual({});
  });
});
